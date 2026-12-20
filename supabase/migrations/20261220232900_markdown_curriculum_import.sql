-- Existing databases: apply once to enable dedicated Markdown curriculum imports.
BEGIN;

CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
    version TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_schema_migrations FROM anon, authenticated;

INSERT INTO public.app_schema_migrations (version, name)
VALUES ('00000000000000', 'legacy_initial_setup')
ON CONFLICT (version) DO NOTHING;

ALTER TABLE public.curriculum_ingestion_jobs
    ADD COLUMN IF NOT EXISTS semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL;

UPDATE storage.buckets
SET allowed_mime_types = CASE
    WHEN allowed_mime_types IS NULL THEN ARRAY['text/markdown']::TEXT[]
    WHEN 'text/markdown' = ANY(allowed_mime_types) THEN allowed_mime_types
    ELSE array_append(allowed_mime_types, 'text/markdown')
END
WHERE id = 'curriculum-pdfs';

INSERT INTO public.app_schema_migrations (version, name)
VALUES ('20261220232900', 'markdown_curriculum_import')
ON CONFLICT (version) DO NOTHING;

COMMIT;
