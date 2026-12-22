import { CurriculumImporter } from "@/components/curriculum-importer";
import { DataError } from "@/components/data-table";
import { PageHeading } from "@/components/page-heading";
import { requireStaff } from "@/lib/auth";

export default async function CurriculumImportPage() {
  const { supabase } = await requireStaff();
  const [countriesResult, gradesResult, semestersResult, booksResult] = await Promise.all([
    supabase.from("countries").select("id,name").eq("is_active", true).order("sort_order"),
    supabase.from("grades").select("id,country_id,name").eq("is_active", true).order("sort_order"),
    supabase.from("semesters").select("id,grade_id,name").eq("is_active", true).order("sort_order"),
    supabase.from("books").select("id,grade_id,semester_id,name,academic_year").order("name"),
  ]);
  const hasError = countriesResult.error || gradesResult.error || semestersResult.error || booksResult.error;

  return <>
    <PageHeading
      eyebrow="استيراد المناهج"
      title="استيراد ملف Markdown"
      description="اربط ملف المنهج بالدولة والصف والفصل والكتاب، ثم عالجه إلى مقاطع وتضمينات جاهزة للمراجعة."
    />
    {hasError
      ? <DataError message="تعذر تحميل تصنيفات المناهج والكتب. تحقق من إعداد قاعدة البيانات ثم أعد المحاولة." />
      : <CurriculumImporter
          countries={countriesResult.data ?? []}
          grades={gradesResult.data ?? []}
          semesters={semestersResult.data ?? []}
          books={booksResult.data ?? []}
        />}
  </>;
}
