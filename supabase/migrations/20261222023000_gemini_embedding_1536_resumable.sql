-- Upgrade the Gemini embedding model and make ingestion retry/resume compatible.
-- Existing embeddings are invalidated because vectors from different models must not be mixed.

ALTER TABLE public.nodes DROP CONSTRAINT IF EXISTS nodes_embedding_check;
DROP INDEX IF EXISTS public.idx_nodes_embedding_hnsw;
ALTER TABLE public.nodes ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
CREATE INDEX IF NOT EXISTS idx_nodes_embedding_hnsw
    ON public.nodes USING hnsw (embedding extensions.vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

DROP INDEX IF EXISTS public.idx_qb_items_embedding_hnsw;
ALTER TABLE public.question_bank_items ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
CREATE INDEX IF NOT EXISTS idx_qb_items_embedding_hnsw
    ON public.question_bank_items USING hnsw (embedding extensions.vector_cosine_ops);

DROP INDEX IF EXISTS public.idx_study_materials_embedding_hnsw;
ALTER TABLE public.study_materials ALTER COLUMN embedding TYPE extensions.vector(1536) USING NULL;
CREATE INDEX IF NOT EXISTS idx_study_materials_embedding_hnsw
    ON public.study_materials USING hnsw (embedding extensions.vector_cosine_ops);

ALTER TABLE public.curriculum_ingestion_jobs
    ALTER COLUMN embedding_model SET DEFAULT 'gemini-embedding-2';

UPDATE public.curriculum_ingestion_jobs
SET embedding_model = 'gemini-embedding-2',
    status = CASE WHEN status = 'completed' THEN 'failed' ELSE status END,
    error_message = CASE
        WHEN status = 'completed' THEN 'تمت ترقية التضمينات إلى gemini-embedding-2 وبُعد 1536. أعِد معالجة الملف لإنشاء التضمينات الجديدة.'
        ELSE error_message
    END;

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
        SELECT n.id, n.type, n.title, n.content, n.page_number, n.order_index,
               n.parent_id, n.path, n.version, n.book_id,
               ((1.0 - (n.embedding <=> query_embedding)) * 0.85 +
                CASE WHEN v_query <> '' AND (n.title ILIKE '%' || v_query || '%' OR COALESCE(n.content, '') ILIKE '%' || v_query || '%')
                     THEN 0.15 ELSE 0.0 END)::DOUBLE PRECISION AS similarity
        FROM public.nodes n
        INNER JOIN public.books b ON b.id = n.book_id
        INNER JOIN public.grades g ON g.id = b.grade_id
        WHERE n.is_published = TRUE AND b.is_published = TRUE AND n.embedding IS NOT NULL
          AND (v_country_id IS NULL OR COALESCE(n.country_id, g.country_id) = v_country_id)
          AND (v_grade_id IS NULL OR COALESCE(n.grade_id, b.grade_id) = v_grade_id)
          AND (v_semester_id IS NULL OR COALESCE(n.semester_id, b.semester_id) = v_semester_id)
        ORDER BY n.embedding <=> query_embedding ASC
        LIMIT v_limit;
    ELSE
        RETURN QUERY
        SELECT n.id, n.type, n.title, n.content, n.page_number, n.order_index,
               n.parent_id, n.path, n.version, n.book_id,
               CASE WHEN v_query = '' THEN 0.0 ELSE
                 ts_rank(n.search_tsv, websearch_to_tsquery('arabic', v_query))::DOUBLE PRECISION
               END AS similarity
        FROM public.nodes n
        INNER JOIN public.books b ON b.id = n.book_id
        INNER JOIN public.grades g ON g.id = b.grade_id
        WHERE n.is_published = TRUE AND b.is_published = TRUE
          AND (v_country_id IS NULL OR COALESCE(n.country_id, g.country_id) = v_country_id)
          AND (v_grade_id IS NULL OR COALESCE(n.grade_id, b.grade_id) = v_grade_id)
          AND (v_semester_id IS NULL OR COALESCE(n.semester_id, b.semester_id) = v_semester_id)
          AND (v_query = '' OR n.search_tsv @@ websearch_to_tsquery('arabic', v_query))
        ORDER BY similarity DESC, n.order_index ASC
        LIMIT v_limit;
    END IF;
END;
$$;
