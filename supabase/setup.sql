-- ============================================================================
-- مساعد دراستي (StudyAI) — Supabase PostgreSQL Schema, pgvector RAG, Billing & Seed
-- ============================================================================
-- Compatible with:
--   1. Android App (`com.example.core.network.SupabaseClient` & RoomDB entities)
--   2. Web Admin Portal (Next.js / Supabase SSR / Edge Functions)
--
-- Features included:
--   • Multi-country, Multi-grade, Multi-semester Curriculum Hierarchy
--   • pgvector (1536-dim for Gemini `gemini-embedding-2`) + HNSW index
--   • Hybrid Vector + Full-Text RPC (`match_curriculum_embeddings`)
--   • Question Bank & Study Materials (compatible with Android DTOs)
--   • User Profiles, RBAC Roles, Subscription Plans, Subscriptions & Invoices
--   • Curriculum Ingestion Jobs tracking for Web Admin uploads
--   • Zero-Trust Row Level Security (RLS) & Privilege-Escalation Guards
--   • Idempotent Seed Data (safe to re-run in Supabase SQL Editor)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. EXTENSIONS
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- Make sure extensions schema is accessible
SET search_path TO public, extensions;

-- ----------------------------------------------------------------------------
-- 1. UTILITY FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

-- Automatically update `updated_at` timestamp on row modification
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. CURRICULUM HIERARCHY TABLES (Country -> Grade -> Semester -> Book -> Unit -> Lesson -> Nodes)
-- ----------------------------------------------------------------------------

-- 2.1 Countries
CREATE TABLE IF NOT EXISTS public.countries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE,
    flag_emoji TEXT DEFAULT '🏳️',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 Grades / Academic Tracks
CREATE TABLE IF NOT EXISTS public.grades (
    id TEXT PRIMARY KEY,
    country_id TEXT NOT NULL REFERENCES public.countries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    track TEXT DEFAULT 'general', -- e.g. 'scientific', 'literary', 'general'
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grades_country_id ON public.grades(country_id);

-- 2.3 Semesters / Academic Terms
CREATE TABLE IF NOT EXISTS public.semesters (
    id TEXT PRIMARY KEY,
    grade_id TEXT,
    term_number SMALLINT NOT NULL CHECK (term_number IN (0, 1, 2, 3)), -- 0 = Full Year, 1 = Term 1, 2 = Term 2
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'semesters'
          AND column_name = 'grade_id'
    ) THEN
        ALTER TABLE public.semesters DROP CONSTRAINT IF EXISTS semesters_grade_id_fkey;
        ALTER TABLE public.semesters ALTER COLUMN grade_id DROP NOT NULL;
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_semesters_grade_id ON public.semesters(grade_id);

-- 2.4 Books / Textbooks (Mapped directly to Android BookEntity & SupabaseBookDto)
CREATE TABLE IF NOT EXISTS public.books (
    id TEXT PRIMARY KEY,
    grade_id TEXT NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    subject_code TEXT,
    academic_year TEXT DEFAULT '2025-2026',
    version INTEGER NOT NULL DEFAULT 1,
    cover_url TEXT,
    pdf_storage_path TEXT,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_books_grade_id ON public.books(grade_id);
CREATE INDEX IF NOT EXISTS idx_books_semester_id ON public.books(semester_id);

-- 2.5 Units / Chapters (Mapped directly to Android UnitEntity & SupabaseUnitDto)
CREATE TABLE IF NOT EXISTS public.units (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.units ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_units_book_id ON public.units(book_id, order_index);

-- 2.6 Lessons (Mapped directly to Android LessonEntity & SupabaseLessonDto)
CREATE TABLE IF NOT EXISTS public.lessons (
    id TEXT PRIMARY KEY,
    unit_id TEXT NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    summary TEXT,
    page_number INTEGER DEFAULT 1,
    order_index INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_lessons_unit_id ON public.lessons(unit_id, order_index);

-- 2.7 Hierarchical Curriculum Nodes & Vector Embeddings (RAG Source of Truth)
-- Mapped directly to Android NodeEntity & SupabaseNodeDto
CREATE TABLE IF NOT EXISTS public.nodes (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
    country_id TEXT REFERENCES public.countries(id) ON DELETE SET NULL,
    grade_id TEXT REFERENCES public.grades(id) ON DELETE SET NULL,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    type TEXT NOT NULL DEFAULT 'lesson' CHECK (type IN ('book', 'unit', 'lesson', 'section', 'concept', 'formula', 'summary', 'exercise')),
    title TEXT NOT NULL,
    content TEXT,
    page_number INTEGER,
    order_index INTEGER NOT NULL DEFAULT 0,
    parent_id TEXT REFERENCES public.nodes(id) ON DELETE SET NULL,
    path TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    token_count INTEGER DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- 1536 dimensions for Gemini gemini-embedding-2
    embedding extensions.vector(1536),
    search_tsv TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('arabic', COALESCE(title, '') || ' ' || COALESCE(content, ''))
    ) STORED,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nodes_book_id ON public.nodes(book_id, order_index);
CREATE INDEX IF NOT EXISTS idx_nodes_context ON public.nodes(country_id, grade_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_nodes_parent_id ON public.nodes(parent_id);
CREATE INDEX IF NOT EXISTS idx_nodes_search_tsv ON public.nodes USING GIN(search_tsv);
CREATE INDEX IF NOT EXISTS idx_nodes_title_trgm ON public.nodes USING GIN(title extensions.gin_trgm_ops);
-- HNSW cosine similarity index for fast semantic vector RAG queries
CREATE INDEX IF NOT EXISTS idx_nodes_embedding_hnsw
    ON public.nodes USING hnsw (embedding extensions.vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- ----------------------------------------------------------------------------
-- 3. QUESTION BANK & STUDY MATERIALS TABLES
-- ----------------------------------------------------------------------------

-- 3.1 Question Bank Subjects (Mapped to QuestionBankSubjectEntity)
CREATE TABLE IF NOT EXISTS public.question_bank_subjects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '📘',
    color_hex TEXT NOT NULL DEFAULT '#3B82F6',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.question_bank_subjects ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- 3.2 Question Bank Sections (Mapped to QuestionBankSectionEntity)
CREATE TABLE IF NOT EXISTS public.question_bank_sections (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL REFERENCES public.question_bank_subjects(id) ON DELETE CASCADE,
    grade_id TEXT REFERENCES public.grades(id) ON DELETE SET NULL,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.question_bank_sections ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_qb_sections_subject ON public.question_bank_sections(subject_id);

-- 3.3 Question Bank Items (Mapped directly to SupabaseQuestionItemDto)
CREATE TABLE IF NOT EXISTS public.question_bank_items (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL REFERENCES public.question_bank_sections(id) ON DELETE CASCADE,
    subject_id TEXT NOT NULL REFERENCES public.question_bank_subjects(id) ON DELETE CASCADE,
    country_id TEXT REFERENCES public.countries(id) ON DELETE SET NULL,
    grade_id TEXT REFERENCES public.grades(id) ON DELETE SET NULL,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    question_text TEXT NOT NULL,
    option_a TEXT NOT NULL,
    option_b TEXT NOT NULL,
    option_c TEXT NOT NULL,
    option_d TEXT NOT NULL,
    correct_answer INTEGER NOT NULL CHECK (correct_answer BETWEEN 0 AND 3),
    explanation TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL DEFAULT '2024',
    is_ministerial BOOLEAN NOT NULL DEFAULT TRUE,
    difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
    embedding extensions.vector(1536),
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qb_items_section ON public.question_bank_items(section_id);
CREATE INDEX IF NOT EXISTS idx_qb_items_subject ON public.question_bank_items(subject_id);
CREATE INDEX IF NOT EXISTS idx_qb_items_context ON public.question_bank_items(country_id, grade_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_qb_items_embedding_hnsw
    ON public.question_bank_items USING hnsw (embedding extensions.vector_cosine_ops);

-- 3.4 Study Materials & Summaries (Mapped directly to SupabaseStudyMaterialDto)
CREATE TABLE IF NOT EXISTS public.study_materials (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    content_markdown TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'الصف الثالث الثانوي',
    country_id TEXT REFERENCES public.countries(id) ON DELETE SET NULL,
    grade_id TEXT REFERENCES public.grades(id) ON DELETE SET NULL,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    embedding extensions.vector(1536),
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_materials_grade ON public.study_materials(grade_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_study_materials_embedding_hnsw
    ON public.study_materials USING hnsw (embedding extensions.vector_cosine_ops);

-- ----------------------------------------------------------------------------
-- 4. USERS, ROLES, SUBSCRIPTIONS & BILLING TABLES
-- ----------------------------------------------------------------------------

-- 4.1 User Profiles (1-to-1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE,
    full_name TEXT NOT NULL DEFAULT 'طالب جديد',
    phone TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'editor', 'admin', 'super_admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
    country_id TEXT REFERENCES public.countries(id) ON DELETE SET NULL DEFAULT 'yemen',
    grade_id TEXT REFERENCES public.grades(id) ON DELETE SET NULL DEFAULT 'g12_sc',
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    preferred_book_id TEXT REFERENCES public.books(id) ON DELETE SET NULL,
    ai_messages_used_this_month INTEGER NOT NULL DEFAULT 0,
    ai_quota_reset_at TIMESTAMPTZ NOT NULL DEFAULT (DATE_TRUNC('month', NOW()) + INTERVAL '1 month'),
    last_seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_context ON public.profiles(country_id, grade_id);

-- Helper: Check if the currently authenticated user is an admin or curriculum editor
CREATE OR REPLACE FUNCTION public.is_curriculum_editor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('editor', 'admin', 'super_admin')
          AND status = 'active'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('admin', 'super_admin')
          AND status = 'active'
    );
$$;

-- Auto-create profile when a user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, avatar_url, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', 'طالب جديد'),
        NEW.raw_user_meta_data ->> 'avatar_url',
        'student' -- Always enforce least privilege on self-registration
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- Prevent non-admin users from escalating their own role, status, or AI quota
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF auth.role() = 'authenticated' AND NOT public.is_admin() THEN
        NEW.role = OLD.role;
        NEW.status = OLD.status;
        NEW.ai_messages_used_this_month = OLD.ai_messages_used_this_month;
        NEW.ai_quota_reset_at = OLD.ai_quota_reset_at;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- 4.2 Subscription Plans (Catalog)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    description_ar TEXT NOT NULL,
    billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('free', 'monthly', 'semester', 'yearly', 'lifetime')),
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    monthly_ai_message_limit INTEGER NOT NULL DEFAULT 50, -- -1 = unlimited
    offline_books_limit INTEGER NOT NULL DEFAULT 2,       -- -1 = unlimited
    features JSONB NOT NULL DEFAULT '[]'::jsonb,
    stripe_price_id TEXT,
    google_play_product_id TEXT,
    is_popular BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4.3 User Subscriptions
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'expired')),
    provider TEXT NOT NULL DEFAULT 'manual' CHECK (provider IN ('stripe', 'google_play', 'moyasar', 'paytabs', 'manual')),
    provider_customer_id TEXT,
    provider_subscription_id TEXT UNIQUE,
    current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    canceled_at TIMESTAMPTZ,
    trial_ends_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subs_user_status ON public.user_subscriptions(user_id, status);

-- 4.4 Invoices
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START 1001;

CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number TEXT NOT NULL UNIQUE DEFAULT ('INV-' || TO_CHAR(NOW(), 'YYYYMM') || '-' || LPAD(NEXTVAL('public.invoice_number_seq')::TEXT, 5, '0')),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES public.user_subscriptions(id) ON DELETE SET NULL,
    plan_id TEXT REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'paid', 'void', 'uncollectible', 'refunded')),
    subtotal_cents INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
    discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
    total_cents INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    provider TEXT NOT NULL DEFAULT 'manual',
    provider_invoice_id TEXT UNIQUE,
    hosted_invoice_url TEXT,
    invoice_pdf_url TEXT,
    line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);

-- 4.5 Payment Transactions (Audit Ledger)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    payment_method TEXT DEFAULT 'card',
    status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
    provider TEXT NOT NULL,
    provider_payment_intent_id TEXT UNIQUE,
    failure_reason TEXT,
    raw_webhook_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_invoice ON public.payment_transactions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_user ON public.payment_transactions(user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. WEB ADMIN INGESTION JOBS (PDF -> Chunking -> Gemini Vector Embeddings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.curriculum_ingestion_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    book_id TEXT NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    source_file_path TEXT NOT NULL, -- Path inside Supabase Storage bucket `curriculum-pdfs`
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'extracting', 'chunking', 'embedding', 'completed', 'failed')),
    total_chunks INTEGER NOT NULL DEFAULT 0,
    processed_chunks INTEGER NOT NULL DEFAULT 0,
    embedding_model TEXT NOT NULL DEFAULT 'gemini-embedding-2',
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.curriculum_ingestion_jobs
    ADD COLUMN IF NOT EXISTS semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_book ON public.curriculum_ingestion_jobs(book_id, created_at DESC);

-- Attach updated_at triggers
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'countries', 'grades', 'semesters', 'books', 'units', 'lessons', 'nodes',
        'question_bank_items', 'study_materials', 'profiles', 'subscription_plans',
        'user_subscriptions', 'invoices', 'curriculum_ingestion_jobs'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at_%I ON public.%I;', tbl, tbl);
        EXECUTE format('CREATE TRIGGER trg_set_updated_at_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RAG VECTOR & HYBRID SEARCH RPC FUNCTIONS
-- ----------------------------------------------------------------------------

-- 6.1 Primary RPC called directly by Android (`SupabaseClient.kt` -> `rpc/match_curriculum_embeddings`)
-- Supports BOTH:
--   • Pure text queries from Android (`query_text`, `country_id`, `grade_id`, `match_count`)
--   • Semantic vector queries when `query_embedding` is provided by Web Portal / Edge Function
CREATE OR REPLACE FUNCTION public.match_curriculum_embeddings(
    query_text TEXT DEFAULT '',
    country_id TEXT DEFAULT NULL,
    grade_id TEXT DEFAULT NULL,
    match_count INTEGER DEFAULT 10,
    semester_id TEXT DEFAULT NULL,
    query_embedding extensions.vector(1536) DEFAULT NULL
)
RETURNS TABLE (
    id TEXT,
    type TEXT,
    title TEXT,
    content TEXT,
    page_number INTEGER,
    order_index INTEGER,
    parent_id TEXT,
    path TEXT,
    version INTEGER,
    book_id TEXT,
    similarity DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
    v_country_id TEXT := NULLIF(TRIM(country_id), '');
    v_grade_id TEXT := NULLIF(TRIM(grade_id), '');
    v_semester_id TEXT := NULLIF(TRIM(semester_id), '');
    v_query TEXT := TRIM(COALESCE(query_text, ''));
    v_limit INTEGER := GREATEST(1, LEAST(COALESCE(match_count, 10), 50));
BEGIN
    IF query_embedding IS NOT NULL THEN
        RETURN QUERY
        SELECT
            n.id,
            n.type,
            n.title,
            n.content,
            n.page_number,
            n.order_index,
            n.parent_id,
            n.path,
            n.version,
            n.book_id,
            (
                (1.0 - (n.embedding <=> query_embedding)) * 0.85
                + CASE
                    WHEN v_query <> '' AND (n.title ILIKE '%' || v_query || '%' OR COALESCE(n.content, '') ILIKE '%' || v_query || '%')
                    THEN 0.15
                    ELSE 0.0
                  END
            )::DOUBLE PRECISION AS similarity
        FROM public.nodes n
        INNER JOIN public.books b ON b.id = n.book_id
        INNER JOIN public.grades g ON g.id = b.grade_id
        WHERE n.is_published = TRUE
          AND b.is_published = TRUE
          AND n.embedding IS NOT NULL
          AND (v_country_id IS NULL OR COALESCE(n.country_id, g.country_id) = v_country_id)
          AND (v_grade_id IS NULL OR COALESCE(n.grade_id, b.grade_id) = v_grade_id)
          AND (v_semester_id IS NULL OR COALESCE(n.semester_id, b.semester_id) = v_semester_id)
        ORDER BY n.embedding <=> query_embedding ASC
        LIMIT v_limit;
    ELSE
        RETURN QUERY
        SELECT
            n.id,
            n.type,
            n.title,
            n.content,
            n.page_number,
            n.order_index,
            n.parent_id,
            n.path,
            n.version,
            n.book_id,
            GREATEST(
                COALESCE(extensions.similarity(n.title, v_query), 0)::DOUBLE PRECISION,
                CASE
                    WHEN v_query <> '' AND n.search_tsv @@ plainto_tsquery('arabic', v_query)
                    THEN ts_rank_cd(n.search_tsv, plainto_tsquery('arabic', v_query))::DOUBLE PRECISION + 0.5
                    WHEN v_query <> '' AND (n.title ILIKE '%' || v_query || '%' OR COALESCE(n.content, '') ILIKE '%' || v_query || '%')
                    THEN 0.65
                    ELSE 0.1
                END
            ) AS similarity
        FROM public.nodes n
        INNER JOIN public.books b ON b.id = n.book_id
        INNER JOIN public.grades g ON g.id = b.grade_id
        WHERE n.is_published = TRUE
          AND b.is_published = TRUE
          AND (v_country_id IS NULL OR COALESCE(n.country_id, g.country_id) = v_country_id)
          AND (v_grade_id IS NULL OR COALESCE(n.grade_id, b.grade_id) = v_grade_id)
          AND (v_semester_id IS NULL OR COALESCE(n.semester_id, b.semester_id) = v_semester_id)
          AND (
              v_query = ''
              OR n.search_tsv @@ plainto_tsquery('arabic', v_query)
              OR n.title ILIKE '%' || v_query || '%'
              OR COALESCE(n.content, '') ILIKE '%' || v_query || '%'
          )
        ORDER BY similarity DESC, n.order_index ASC
        LIMIT v_limit;
    END IF;
END;
$$;

-- 6.2 Convenience Helper for User Active Entitlement Check (Used by Web App & Edge Functions)
CREATE OR REPLACE FUNCTION public.get_user_active_entitlement(p_user_id UUID DEFAULT auth.uid())
RETURNS TABLE (
    plan_id TEXT,
    plan_name_ar TEXT,
    status TEXT,
    monthly_ai_message_limit INTEGER,
    ai_messages_used_this_month INTEGER,
    offline_books_limit INTEGER,
    current_period_end TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(sp.id, 'plan_free') AS plan_id,
        COALESCE(sp.name_ar, 'الباقة المجانية') AS plan_name_ar,
        COALESCE(us.status, 'active') AS status,
        COALESCE(sp.monthly_ai_message_limit, 50) AS monthly_ai_message_limit,
        COALESCE(p.ai_messages_used_this_month, 0) AS ai_messages_used_this_month,
        COALESCE(sp.offline_books_limit, 2) AS offline_books_limit,
        us.current_period_end
    FROM public.profiles p
    LEFT JOIN LATERAL (
        SELECT s.*
        FROM public.user_subscriptions s
        WHERE s.user_id = p.id
          AND s.status IN ('active', 'trialing')
          AND s.current_period_end > NOW()
        ORDER BY s.current_period_end DESC
        LIMIT 1
    ) us ON TRUE
    LEFT JOIN public.subscription_plans sp ON sp.id = COALESCE(us.plan_id, 'plan_free')
    WHERE p.id = p_user_id;
$$;

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) POLICIES (Zero-Trust Security)
-- ----------------------------------------------------------------------------

ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_ingestion_jobs ENABLE ROW LEVEL SECURITY;

-- Curriculum Read Policies (Android & Web readers via anon/authenticated key)
DROP POLICY IF EXISTS "Public read active countries" ON public.countries;
CREATE POLICY "Public read active countries" ON public.countries
    FOR SELECT USING (is_active = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read active grades" ON public.grades;
CREATE POLICY "Public read active grades" ON public.grades
    FOR SELECT USING (is_active = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read active semesters" ON public.semesters;
CREATE POLICY "Public read active semesters" ON public.semesters
    FOR SELECT USING (is_active = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read published books" ON public.books;
CREATE POLICY "Public read published books" ON public.books
    FOR SELECT USING (is_published = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read units of published books" ON public.units;
CREATE POLICY "Public read units of published books" ON public.units
    FOR SELECT USING (
        is_active = TRUE AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = units.book_id AND b.is_published = TRUE)
        OR public.is_curriculum_editor()
    );

DROP POLICY IF EXISTS "Public read lessons" ON public.lessons;
CREATE POLICY "Public read lessons" ON public.lessons
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.units u
            JOIN public.books b ON b.id = u.book_id
            WHERE u.id = lessons.unit_id AND u.is_active = TRUE AND b.is_published = TRUE
        )
        AND lessons.is_active = TRUE
        OR public.is_curriculum_editor()
    );

DROP POLICY IF EXISTS "Public read published nodes" ON public.nodes;
CREATE POLICY "Public read published nodes" ON public.nodes
    FOR SELECT USING (is_published = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read question bank subjects" ON public.question_bank_subjects;
CREATE POLICY "Public read question bank subjects" ON public.question_bank_subjects
    FOR SELECT USING (is_active = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read question bank sections" ON public.question_bank_sections;
CREATE POLICY "Public read question bank sections" ON public.question_bank_sections
    FOR SELECT USING (is_active = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read published question items" ON public.question_bank_items;
CREATE POLICY "Public read published question items" ON public.question_bank_items
    FOR SELECT USING (is_published = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read published study materials" ON public.study_materials;
CREATE POLICY "Public read published study materials" ON public.study_materials
    FOR SELECT USING (is_published = TRUE OR public.is_curriculum_editor());

DROP POLICY IF EXISTS "Public read active subscription plans" ON public.subscription_plans;
CREATE POLICY "Public read active subscription plans" ON public.subscription_plans
    FOR SELECT USING (is_active = TRUE OR public.is_admin());

-- Curriculum Write Policies (Editors & Admins only)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'countries', 'grades', 'semesters', 'books', 'units', 'lessons', 'nodes',
        'question_bank_subjects', 'question_bank_sections', 'question_bank_items',
        'study_materials', 'curriculum_ingestion_jobs'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Editors manage %I" ON public.%I;', tbl, tbl);
        EXECUTE format('CREATE POLICY "Editors manage %I" ON public.%I FOR ALL USING (public.is_curriculum_editor()) WITH CHECK (public.is_curriculum_editor());', tbl, tbl);
    END LOOP;
END;
$$;

-- User Profiles Policies
DROP POLICY IF EXISTS "Users view own profile or admin" ON public.profiles;
CREATE POLICY "Users view own profile or admin" ON public.profiles
    FOR SELECT USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users update own profile or admin" ON public.profiles;
CREATE POLICY "Users update own profile or admin" ON public.profiles
    FOR UPDATE USING (auth.uid() = id OR public.is_admin())
    WITH CHECK (auth.uid() = id OR public.is_admin());

-- Subscriptions & Invoices Policies (Owner Read, Admin/Service Write)
DROP POLICY IF EXISTS "Admins manage subscription plans" ON public.subscription_plans;
CREATE POLICY "Admins manage subscription plans" ON public.subscription_plans
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own subscriptions or admin" ON public.user_subscriptions;
CREATE POLICY "Users read own subscriptions or admin" ON public.user_subscriptions
    FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage user subscriptions" ON public.user_subscriptions;
CREATE POLICY "Admins manage user subscriptions" ON public.user_subscriptions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own invoices or admin" ON public.invoices;
CREATE POLICY "Users read own invoices or admin" ON public.invoices
    FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage invoices" ON public.invoices;
CREATE POLICY "Admins manage invoices" ON public.invoices
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own transactions or admin" ON public.payment_transactions;
CREATE POLICY "Users read own transactions or admin" ON public.payment_transactions
    FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage transactions" ON public.payment_transactions;
CREATE POLICY "Admins manage transactions" ON public.payment_transactions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. SEED DATA (Countries, Grades, Semesters, Books, Units, Lessons, Nodes, Questions, Plans)
-- ----------------------------------------------------------------------------

-- 8.1 Countries
INSERT INTO public.countries (id, name, code, flag_emoji, sort_order) VALUES
    ('yemen', 'اليمن 🇾🇪', 'YE', '🇾🇪', 1),
    ('saudi', 'المملكة العربية السعودية 🇸🇦', 'SA', '🇸🇦', 2),
    ('egypt', 'جمهورية مصر العربية 🇪🇬', 'EG', '🇪🇬', 3),
    ('palestine', 'فلسطين 🇵🇸', 'PS', '🇵🇸', 4)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    code = EXCLUDED.code,
    flag_emoji = EXCLUDED.flag_emoji,
    sort_order = EXCLUDED.sort_order;

-- 8.2 Grades (Matching Android `g12_sc`, `g12_lit`, `g11`, `g10`)
INSERT INTO public.grades (id, country_id, name, track, sort_order) VALUES
    ('g12_sc', 'yemen', 'الثالث الثانوي - القسم العلمي', 'scientific', 1),
    ('g12_lit', 'yemen', 'الثالث الثانوي - القسم الأدبي', 'literary', 2),
    ('g11', 'yemen', 'الثاني الثانوي', 'scientific', 3),
    ('g10', 'yemen', 'الأول الثانوي', 'general', 4),
    ('sa_g12_sc', 'saudi', 'الثالث الثانوي - مسار العلوم الطبيعية', 'scientific', 1),
    ('eg_g12_sc', 'egypt', 'الثالث الثانوي - علمي علوم/رياضيات', 'scientific', 1)
ON CONFLICT (id) DO UPDATE SET
    country_id = EXCLUDED.country_id,
    name = EXCLUDED.name,
    track = EXCLUDED.track,
    sort_order = EXCLUDED.sort_order;

-- 8.3 Semesters
INSERT INTO public.semesters (id, term_number, name, sort_order) VALUES
    ('academic_year_full', 0, 'العام الدراسي الكامل (المنهج الوزاري)', 1),
    ('semester_1', 1, 'الفصل الدراسي الأول', 2),
    ('semester_2', 2, 'الفصل الدراسي الثاني', 3)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    term_number = EXCLUDED.term_number,
    sort_order = EXCLUDED.sort_order;

-- 8.4 Official Yemeni Grade 12 Scientific Books
INSERT INTO public.books (id, grade_id, semester_id, name, subject_code, version, is_published) VALUES
    ('phy_12', 'g12_sc', 'academic_year_full', 'الفيزياء - الثالث الثانوي العلمي', 'PHY', 1, TRUE),
    ('chem_12', 'g12_sc', 'academic_year_full', 'الكيمياء - الثالث الثانوي العلمي', 'CHEM', 1, TRUE),
    ('math_12', 'g12_sc', 'academic_year_full', 'الرياضيات (التفاضل والتكامل والجبر والهندسة)', 'MATH', 1, TRUE),
    ('bio_12', 'g12_sc', 'academic_year_full', 'الأحياء - الثالث الثانوي العلمي', 'BIO', 1, TRUE),
    ('ara_12', 'g12_sc', 'academic_year_full', 'اللغة العربية - الثالث الثانوي', 'ARA', 1, TRUE),
    ('eng_12', 'g12_sc', 'academic_year_full', 'English Course for Yemen - Book 6', 'ENG', 1, TRUE)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    semester_id = EXCLUDED.semester_id,
    version = EXCLUDED.version,
    is_published = EXCLUDED.is_published;

-- 8.5 Sample Units
INSERT INTO public.units (id, book_id, semester_id, title, description, order_index) VALUES
    ('phy_12_u1', 'phy_12', 'semester_1', 'الوحدة الأولى: كمية التحرك الخطي والمقذوفات', 'كمية التحرك، الدفع، التصادمات، والمقذوفات في بعدين', 1),
    ('phy_12_u2', 'phy_12', 'semester_1', 'الوحدة الثانية: التيار المتردد والحث الكهرومغناطيسي', 'قوانين فاراداي ولنز، المولدات، ودوائر RLC', 2),
    ('chem_12_u1', 'chem_12', 'semester_1', 'الوحدة الأولى: العناصر الانتقالية والاتزان الكيميائي', 'خواص السلسلة الانتقالية الأولى وقوانين الاتزان Kc و Kp', 1),
    ('math_12_u1', 'math_12', 'semester_1', 'الوحدة الأولى: الأعداد المركبة ومبدأ العد', 'الصورة الجبرية والقطبية ونظرية ديموافر والتباديل والتوافيق', 1),
    ('bio_12_u1', 'bio_12', 'semester_1', 'الوحدة الأولى: التنسيق العصبي والهرموني والوراثة', 'السيال العصبي، الغدد الصماء، وتضاعف DNA', 1)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    order_index = EXCLUDED.order_index;

-- 8.6 Sample Lessons
INSERT INTO public.lessons (id, unit_id, title, content, page_number, order_index) VALUES
    (
        'phy_12_u1_l1',
        'phy_12_u1',
        'كمية التحرك الخطي وحفظها',
        'تُعرَّف كمية التحرك الخطي (P) بأنها حاصل ضرب كتلة الجسم (m) في سرعته المتجهة (v)، أي أن P = m · v، ووحدة قياسها في النظام الدولي هي (kg·m/s) وتكافئ (N·s). ينص قانون حفظ كمية التحرك على أن كمية التحرك الكلية لنظام معزول تبقى ثابتة ما لم تؤثر عليه قوة خارجية محصلة.',
        12,
        1
    ),
    (
        'phy_12_u2_l1',
        'phy_12_u2',
        'التيار المتردد والقيمة الفعالة',
        'التيار المتردد هو تيار يتغير مقداره واتجاهه دورياً مع الزمن. تُعطى القيمة اللحظية بالعلاقة I = I_max · sin(ωt). القيمة الفعالة للتيار المتردد تساوي I_eff = I_max / √2 ≈ 0.707 · I_max، وهي شدة التيار المستمر الذي يولد نفس الطاقة الحرارية في المقاومة نفسها خلال الزمن نفسه.',
        48,
        1
    ),
    (
        'math_12_u1_l1',
        'math_12_u1',
        'الصورة القطبية للعدد المركب ونظرية ديموافر',
        'إذا كان العدد المركب ع = س + ت ص، فإن مقياسه ر = √(س² + ص²) وسعته هـ = ظا⁻¹(ص/س). وتُكتب صورته القطبية ع = ر(جتا هـ + ت جا هـ) = [ر، هـ]. وبحسب نظرية ديموافر فإن ع^ن = ر^ن (جتا ن هـ + ت جا ن هـ).',
        18,
        1
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    content = EXCLUDED.content,
    page_number = EXCLUDED.page_number,
    order_index = EXCLUDED.order_index;

-- 8.7 Curriculum Nodes (Tree + Searchable RAG Chunks; `embedding` populated by Web Admin / Edge Function)
INSERT INTO public.nodes (id, book_id, country_id, grade_id, semester_id, type, title, content, page_number, order_index, parent_id, path, version, is_published) VALUES
    ('node_phy_12_u1', 'phy_12', 'yemen', 'g12_sc', 'semester_1', 'unit', 'الوحدة الأولى: كمية التحرك الخطي والمقذوفات', 'تشمل مفاهيم كمية التحرك والدفع والتصادم المرن وغير المرن والمقذوفات.', 10, 1, NULL, '/phy_12/u1', 1, TRUE),
    ('node_phy_12_u1_l1', 'phy_12', 'yemen', 'g12_sc', 'semester_1', 'lesson', 'كمية التحرك الخطي وحفظها', 'P = m * v، الدفع J = F * Δt = ΔP. في التصادم المرن يُحفظ كل من كمية التحرك وطاقة الحركة.', 12, 1, 'node_phy_12_u1', '/phy_12/u1/l1', 1, TRUE),
    ('node_phy_12_u2', 'phy_12', 'yemen', 'g12_sc', 'semester_1', 'unit', 'الوحدة الثانية: التيار المتردد والحث الكهرومغناطيسي', 'دراسة دوائر التيار المتردد والمفاعلة الحثية والسعوية والرنين.', 45, 2, NULL, '/phy_12/u2', 1, TRUE),
    ('node_phy_12_u2_l1', 'phy_12', 'yemen', 'g12_sc', 'semester_1', 'lesson', 'التيار المتردد والقيمة الفعالة', 'I_eff = I_max / √2، المفاعلة الحثية XL = 2πfL، والمفاعلة السعوية XC = 1 / (2πfC).', 48, 1, 'node_phy_12_u2', '/phy_12/u2/l1', 1, TRUE),
    ('node_math_12_u1', 'math_12', 'yemen', 'g12_sc', 'semester_1', 'unit', 'الوحدة الأولى: الأعداد المركبة', 'العمليات على الأعداد المركبة في الصورة الجبرية والقطبية.', 15, 1, NULL, '/math_12/u1', 1, TRUE),
    ('node_math_12_u1_l1', 'math_12', 'yemen', 'g12_sc', 'semester_1', 'lesson', 'نظرية ديموافر وتطبيقاتها', 'حساب قوى وجذور الأعداد المركبة باستخدام الصورة القطبية [ر، هـ].', 18, 1, 'node_math_12_u1', '/math_12/u1/l1', 1, TRUE)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    content = EXCLUDED.content,
    page_number = EXCLUDED.page_number,
    version = EXCLUDED.version;

-- 8.8 Question Bank Subjects, Sections & Ministerial Questions
INSERT INTO public.question_bank_subjects (id, name, emoji, color_hex, sort_order) VALUES
    ('phy', 'الفيزياء', '⚡', '#3B82F6', 1),
    ('chem', 'الكيمياء', '🧪', '#10B981', 2),
    ('math', 'الرياضيات', '📐', '#8B5CF6', 3),
    ('bio', 'الأحياء', '🧬', '#EC4899', 4),
    ('ara', 'اللغة العربية', '📖', '#F59E0B', 5),
    ('eng', 'اللغة الإنجليزية', '🔤', '#06B6D4', 6)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    emoji = EXCLUDED.emoji,
    color_hex = EXCLUDED.color_hex;

INSERT INTO public.question_bank_sections (id, subject_id, grade_id, semester_id, title, description) VALUES
    ('sec_phy_1', 'phy', 'g12_sc', 'academic_year_full', 'النماذج الوزارية - الفيزياء', 'أسئلة اختبارات الشهادة الثانوية اليمنية في الفيزياء'),
    ('sec_chem_1', 'chem', 'g12_sc', 'academic_year_full', 'النماذج الوزارية - الكيمياء', 'أسئلة اختبارات الشهادة الثانوية اليمنية في الكيمياء'),
    ('sec_math_1', 'math', 'g12_sc', 'academic_year_full', 'النماذج الوزارية - الرياضيات', 'أسئلة الجبر والهندسة والتفاضل والتكامل')
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description;

INSERT INTO public.question_bank_items (id, section_id, subject_id, country_id, grade_id, semester_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, year, is_ministerial, difficulty) VALUES
    (
        'qb_phy_ye_2024_1',
        'sec_phy_1',
        'phy',
        'yemen',
        'g12_sc',
        'semester_1',
        'جسم كتلته 4 kg يتحرك بسرعة 5 m/s، ما مقدار كمية تحركه الخطي بوحدة kg·m/s؟',
        '9',
        '20',
        '1.25',
        '40',
        1,
        'كمية التحرك الخطي P = m × v = 4 × 5 = 20 kg·m/s.',
        '2024',
        TRUE,
        'easy'
    ),
    (
        'qb_phy_ye_2024_2',
        'sec_phy_1',
        'phy',
        'yemen',
        'g12_sc',
        'semester_1',
        'في دائرة تيار متردد تحتوي على ملف حث نقي فقط، فإن فرق الطور بين الجهد والتيار يساوي:',
        'صفر',
        '90° ويتقدم الجهد على التيار',
        '90° ويتأخر الجهد عن التيار',
        '180°',
        1,
        'في الملف الحثي النقي يتقدم فرق الجهد على شدة التيار بزاوية طور مقدارها 90° (π/2).',
        '2024',
        TRUE,
        'medium'
    ),
    (
        'qb_math_ye_2024_1',
        'sec_math_1',
        'math',
        'yemen',
        'g12_sc',
        'semester_1',
        'إذا كان العدد المركب ع = 1 + ت، فإن مقياسه يساوي:',
        '1',
        '2',
        '√2',
        '√3',
        2,
        'مقياس العدد المركب ر = √(س² + ص²) = √(1² + 1²) = √2.',
        '2024',
        TRUE,
        'easy'
    )
ON CONFLICT (id) DO UPDATE SET
    question_text = EXCLUDED.question_text,
    correct_answer = EXCLUDED.correct_answer,
    explanation = EXCLUDED.explanation;

-- 8.9 Study Materials
INSERT INTO public.study_materials (id, subject, title, content_markdown, level, country_id, grade_id, semester_id) VALUES
    (
        'mat_phy_12_ac_summary',
        'الفيزياء',
        'ملخص قوانين التيار المتردد ودوائر RLC',
        E'# قوانين التيار المتردد\n\n- **القيمة الفعالة:** $I_{eff} = \\frac{I_{max}}{\\sqrt{2}}$\n- **المفاعلة الحثية:** $X_L = 2\\pi f L$\n- **المفاعلة السعوية:** $X_C = \\frac{1}{2\\pi f C}$\n- **تردد الرنين:** $f_0 = \\frac{1}{2\\pi\\sqrt{LC}}$',
        'الصف الثالث الثانوي - علمي',
        'yemen',
        'g12_sc',
        'semester_1'
    ),
    (
        'mat_math_12_complex_summary',
        'الرياضيات',
        'ملخص الأعداد المركبة ونظرية ديموافر',
        E'# الأعداد المركبة\n\n- **الصورة الجبرية:** $z = x + iy$\n- **المقياس:** $r = \\sqrt{x^2 + y^2}$\n- **ديموافر:** $z^n = r^n(\\cos n\\theta + i\\sin n\\theta)$',
        'الصف الثالث الثانوي - علمي',
        'yemen',
        'g12_sc',
        'semester_1'
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    content_markdown = EXCLUDED.content_markdown;

-- 8.10 Subscription Plans
INSERT INTO public.subscription_plans (
    id, slug, name_ar, name_en, description_ar, billing_cycle,
    price_cents, currency, monthly_ai_message_limit, offline_books_limit,
    features, is_popular, sort_order
) VALUES
    (
        'plan_free',
        'free',
        'الباقة المجانية',
        'Free Plan',
        'بداية رائعة لتجربة المعلم الذكي والوصول للمناهج الأساسية.',
        'free',
        0,
        'USD',
        50,
        2,
        '["50 رسالة مع المعلم الذكي شهرياً", "تنزيل كتابين للدراسة دون إنترنت", "بنك الأسئلة الوزارية الأساسي"]'::jsonb,
        FALSE,
        1
    ),
    (
        'plan_pro_monthly',
        'pro-monthly',
        'باقة التفوق الشهرية',
        'Pro Monthly',
        'وصول كامل للمعلم الذكي، البحث الدلالي في المناهج، والاختبارات الوزارية.',
        'monthly',
        499,
        'USD',
        1000,
        -1,
        '["1,000 رسالة ذكية شهرياً", "تنزيل جميع الكتب بدون حدود", "تحليل نقاط الضعف بالذكاء الاصطناعي", "دعم الأولوية"]'::jsonb,
        TRUE,
        2
    ),
    (
        'plan_pro_semester',
        'pro-semester',
        'باقة الفصل الدراسي',
        'Semester Pass',
        'مثالية لفصل دراسي كامل بخصم 25% مقارنة بالاشتراك الشهري.',
        'semester',
        1499,
        'USD',
        -1,
        -1,
        '["رسائل غير محدودة مع المعلم الذكي", "جميع الكتب والملخصات دون إنترنت", "اختبارات وزارية تفاعلية غير محدودة"]'::jsonb,
        FALSE,
        3
    ),
    (
        'plan_pro_yearly',
        'pro-yearly',
        'باقة العام الدراسي الكامل',
        'Annual Champion',
        'أفضل قيمة لطلاب الثانوية العامة طوال العام الدراسي.',
        'yearly',
        3999,
        'USD',
        -1,
        -1,
        '["كل مزايا باقة التفوق بلا حدود", "خطة مذاكرة ذكية مخصصة", "خصم أكثر من 33% سنوياً"]'::jsonb,
        FALSE,
        4
    )
ON CONFLICT (id) DO UPDATE SET
    name_ar = EXCLUDED.name_ar,
    price_cents = EXCLUDED.price_cents,
    monthly_ai_message_limit = EXCLUDED.monthly_ai_message_limit,
    offline_books_limit = EXCLUDED.offline_books_limit,
    features = EXCLUDED.features,
    is_popular = EXCLUDED.is_popular;

-- ============================================================================
-- Initial schema, policies, and seed data
-- ============================================================================

-- Storage setup
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    (
        'curriculum-pdfs',
        'curriculum-pdfs',
        FALSE,
        52428800,
        ARRAY[
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'text/markdown'
        ]
    ),
    (
        'book-covers',
        'book-covers',
        TRUE,
        10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Curriculum editors manage curriculum PDFs" ON storage.objects;
CREATE POLICY "Curriculum editors manage curriculum PDFs"
    ON storage.objects
    FOR ALL
    TO authenticated
    USING (
        bucket_id = 'curriculum-pdfs'
        AND public.is_curriculum_editor()
    )
    WITH CHECK (
        bucket_id = 'curriculum-pdfs'
        AND public.is_curriculum_editor()
    );

DROP POLICY IF EXISTS "Public read book covers" ON storage.objects;
CREATE POLICY "Public read book covers"
    ON storage.objects
    FOR SELECT
    TO public
    USING (bucket_id = 'book-covers');

DROP POLICY IF EXISTS "Curriculum editors manage book covers" ON storage.objects;
CREATE POLICY "Curriculum editors manage book covers"
    ON storage.objects
    FOR ALL
    TO authenticated
    USING (
        bucket_id = 'book-covers'
        AND public.is_curriculum_editor()
    )
    WITH CHECK (
        bucket_id = 'book-covers'
        AND public.is_curriculum_editor()
    );

CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
    version TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_schema_migrations FROM anon, authenticated;

INSERT INTO public.app_schema_migrations (version, name)
VALUES ('20261220233000', 'initial_setup')
ON CONFLICT (version) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Idempotent upgrades for databases created by older setup.sql/migration files.
-- setup.sql remains the only SQL file required to initialize or upgrade.
-- ---------------------------------------------------------------------------

UPDATE storage.buckets
SET allowed_mime_types = CASE
    WHEN allowed_mime_types IS NULL THEN ARRAY['text/markdown']::TEXT[]
    WHEN 'text/markdown' = ANY(allowed_mime_types) THEN allowed_mime_types
    ELSE array_append(allowed_mime_types, 'text/markdown')
END
WHERE id = 'curriculum-pdfs';

ALTER TABLE public.curriculum_ingestion_jobs
    ADD COLUMN IF NOT EXISTS semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'semesters'
          AND column_name = 'grade_id'
    ) THEN
        ALTER TABLE public.semesters DROP CONSTRAINT IF EXISTS semesters_grade_id_fkey;
        ALTER TABLE public.semesters ALTER COLUMN grade_id DROP NOT NULL;
    END IF;
END;
$$;

INSERT INTO public.semesters (id, grade_id, term_number, name, is_active, sort_order)
VALUES
    ('academic_year_full', NULL, 0, 'العام الدراسي الكامل (المنهج الوزاري)', TRUE, 1),
    ('semester_1', NULL, 1, 'الفصل الدراسي الأول', TRUE, 2),
    ('semester_2', NULL, 2, 'الفصل الدراسي الثاني', TRUE, 3)
ON CONFLICT (id) DO UPDATE SET
    grade_id = NULL,
    term_number = EXCLUDED.term_number,
    name = EXCLUDED.name,
    is_active = TRUE,
    sort_order = EXCLUDED.sort_order;

DO $$
DECLARE
    target_table_name TEXT;
BEGIN
    FOREACH target_table_name IN ARRAY ARRAY[
        'books','units','nodes','question_bank_sections',
        'question_bank_items','study_materials','profiles',
        'curriculum_ingestion_jobs'
    ]
    LOOP
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns c
            WHERE c.table_schema = 'public'
              AND c.table_name = target_table_name
              AND c.column_name = 'semester_id'
        ) THEN
            EXECUTE format(
                'UPDATE public.%I t
                 SET semester_id = CASE s.term_number
                     WHEN 0 THEN ''academic_year_full''
                     WHEN 1 THEN ''semester_1''
                     WHEN 2 THEN ''semester_2''
                     ELSE t.semester_id
                 END
                 FROM public.semesters s
                 WHERE t.semester_id = s.id
                   AND s.id IN (
                       ''yemen_g12_sc_full'',''yemen_g12_sc_t1'',''yemen_g12_sc_t2'',
                       ''yemen_g12_lit_t1'',''yemen_g12_lit_t2'',
                       ''yemen_g11_t1'',''yemen_g11_t2'',''yemen_g10_t1'',''yemen_g10_t2''
                   )',
                target_table_name
            );
        END IF;
    END LOOP;
END;
$$;

UPDATE public.semesters
SET grade_id = NULL,
    is_active = CASE
        WHEN id IN (
            'yemen_g12_sc_full','yemen_g12_sc_t1','yemen_g12_sc_t2',
            'yemen_g12_lit_t1','yemen_g12_lit_t2',
            'yemen_g11_t1','yemen_g11_t2','yemen_g10_t1','yemen_g10_t2'
        ) THEN FALSE
        ELSE is_active
    END
WHERE grade_id IS NOT NULL OR id IN (
    'yemen_g12_sc_full','yemen_g12_sc_t1','yemen_g12_sc_t2',
    'yemen_g12_lit_t1','yemen_g12_lit_t2',
    'yemen_g11_t1','yemen_g11_t2','yemen_g10_t1','yemen_g10_t2'
);


DO $$
DECLARE
    table_dimensions INTEGER;
BEGIN
    SELECT a.atttypmod - 4
    INTO table_dimensions
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'nodes'
      AND a.attname = 'embedding';

    IF table_dimensions IS DISTINCT FROM 1536 THEN
        DROP INDEX IF EXISTS public.idx_nodes_embedding_hnsw;
        ALTER TABLE public.nodes
            ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
        CREATE INDEX IF NOT EXISTS idx_nodes_embedding_hnsw
            ON public.nodes USING hnsw (embedding extensions.vector_cosine_ops)
            WITH (m = 16, ef_construction = 64);

        DROP INDEX IF EXISTS public.idx_qb_items_embedding_hnsw;
        ALTER TABLE public.question_bank_items
            ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
        CREATE INDEX IF NOT EXISTS idx_qb_items_embedding_hnsw
            ON public.question_bank_items USING hnsw (embedding extensions.vector_cosine_ops);

        DROP INDEX IF EXISTS public.idx_study_materials_embedding_hnsw;
        ALTER TABLE public.study_materials
            ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
        CREATE INDEX IF NOT EXISTS idx_study_materials_embedding_hnsw
            ON public.study_materials USING hnsw (embedding extensions.vector_cosine_ops);

        ALTER TABLE public.curriculum_ingestion_jobs
            ALTER COLUMN embedding_model SET DEFAULT 'gemini-embedding-2';

        UPDATE public.curriculum_ingestion_jobs
        SET embedding_model = 'gemini-embedding-2',
            status = CASE WHEN status = 'completed' THEN 'failed' ELSE status END,
            error_message = CASE
                WHEN status = 'completed'
                THEN 'تمت ترقية التضمينات إلى gemini-embedding-2 وبُعد 1536. أعِد معالجة الملف لإنشاء التضمينات الجديدة.'
                ELSE error_message
            END;
    END IF;
END;
$$;

INSERT INTO public.app_schema_migrations (version, name)
VALUES
    ('20261220232900', 'markdown_curriculum_import'),
    ('20261222023000', 'gemini_embedding_1536_resumable'),
    ('20261222031500', 'global_semesters_auto_ids_filters'),
    ('20261222050000', 'encrypted_ai_settings_and_usage')
ON CONFLICT (version) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read encrypted app settings" ON public.app_settings;
CREATE POLICY "Staff read encrypted app settings" ON public.app_settings
    FOR SELECT TO authenticated
    USING (public.is_curriculum_editor());
DROP POLICY IF EXISTS "Super admins manage app settings" ON public.app_settings;
CREATE POLICY "Super admins manage app settings" ON public.app_settings
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role = 'super_admin' AND p.status = 'active'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role = 'super_admin' AND p.status = 'active'
        )
    );
REVOKE ALL ON public.app_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings TO authenticated;

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    model TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('embedding', 'search', 'ocr')),
    input_count INTEGER NOT NULL DEFAULT 0 CHECK (input_count >= 0),
    input_characters BIGINT NOT NULL DEFAULT 0 CHECK (input_characters >= 0),
    succeeded BOOLEAN NOT NULL,
    error_code TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created_at ON public.ai_usage_logs(created_at DESC);
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff record AI usage" ON public.ai_usage_logs;
CREATE POLICY "Staff record AI usage" ON public.ai_usage_logs
    FOR INSERT TO authenticated
    WITH CHECK (public.is_curriculum_editor());
DROP POLICY IF EXISTS "Admins view AI usage" ON public.ai_usage_logs;
CREATE POLICY "Admins view AI usage" ON public.ai_usage_logs
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin', 'super_admin') AND p.status = 'active'
        )
    );
REVOKE ALL ON public.ai_usage_logs FROM anon;
GRANT SELECT, INSERT ON public.ai_usage_logs TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.ai_usage_logs_id_seq TO authenticated;
