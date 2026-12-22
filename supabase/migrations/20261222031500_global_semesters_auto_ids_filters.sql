-- Make academic semesters global and shared across all countries and grades.
-- Existing grade-specific terms are mapped to the three canonical terms.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'semesters' AND column_name = 'grade_id'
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
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'books','units','nodes','question_bank_sections',
        'question_bank_items','study_materials','profiles',
        'curriculum_ingestion_jobs'
    ]
    LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns c
            WHERE c.table_schema = 'public' AND c.table_name = table_name
              AND c.column_name = 'semester_id'
        ) THEN
            EXECUTE format(
                'UPDATE public.%I t SET semester_id = CASE s.term_number
                    WHEN 0 THEN ''academic_year_full''
                    WHEN 1 THEN ''semester_1''
                    ELSE ''semester_2''
                 END
                 FROM public.semesters s
                 WHERE t.semester_id = s.id',
                table_name
            );
        END IF;
    END LOOP;
END;
$$;

UPDATE public.semesters
SET grade_id = NULL
WHERE grade_id IS NOT NULL;

DELETE FROM public.semesters
WHERE id NOT IN ('academic_year_full', 'semester_1', 'semester_2');
