-- Storage setup for the StudyAI admin portal. Run after curriculum_and_billing_seed.sql.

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
