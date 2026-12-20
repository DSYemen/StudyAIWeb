-- Apply once to an existing project to enable dedicated Markdown curriculum imports.
ALTER TABLE public.curriculum_ingestion_jobs
    ADD COLUMN IF NOT EXISTS semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL;

UPDATE storage.buckets
SET allowed_mime_types = CASE
    WHEN allowed_mime_types IS NULL THEN ARRAY['text/markdown']::TEXT[]
    WHEN 'text/markdown' = ANY(allowed_mime_types) THEN allowed_mime_types
    ELSE array_append(allowed_mime_types, 'text/markdown')
END
WHERE id = 'curriculum-pdfs';
