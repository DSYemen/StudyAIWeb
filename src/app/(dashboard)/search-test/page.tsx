import { DataError } from "@/components/data-table";
import { PageHeading } from "@/components/page-heading";
import { SearchTester } from "@/components/search-tester";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function SearchTestPage() {
  const supabase = await createSupabaseServerClient();
  const [countriesResult, gradesResult, semestersResult] = await Promise.all([
    supabase.from("countries").select("id,name").eq("is_active", true).order("sort_order"),
    supabase.from("grades").select("id,name,country_id").eq("is_active", true).order("sort_order"),
    supabase.from("semesters").select("id,name,grade_id").eq("is_active", true).order("sort_order"),
  ]);
  const error = countriesResult.error || gradesResult.error || semestersResult.error;
  return <>
    <PageHeading eyebrow="الاسترجاع المعزز" title="اختبار البحث الدلالي" description="تحقق من جودة نتائج RAG وسياقها قبل نشر المقاطع في تطبيق مساعد دراستي." />
    {error && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <SearchTester countries={countriesResult.data ?? []} grades={gradesResult.data ?? []} semesters={semestersResult.data ?? []} />
  </>;
}
