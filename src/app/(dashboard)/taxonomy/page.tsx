import { DataTable, DataError } from "@/components/data-table";
import { MutationForm } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function TaxonomyPage() {
  const supabase = await createSupabaseServerClient();
  const [countriesResult, gradesResult, semestersResult] = await Promise.all([
    supabase.from("countries").select("id,name,code,is_active,sort_order").order("sort_order"),
    supabase.from("grades").select("id,country_id,name,track,sort_order").order("sort_order"),
    supabase.from("semesters").select("id,grade_id,term_number,name,sort_order").order("sort_order"),
  ]);
  const countries = countriesResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const semesters = semestersResult.data ?? [];
  const failed = countriesResult.error || gradesResult.error || semestersResult.error;
  const countryNames = Object.fromEntries(countries.map((country) => [country.id, country.name]));
  const gradeNames = Object.fromEntries(grades.map((grade) => [grade.id, grade.name]));

  return <>
    <PageHeading eyebrow="هيكل المنهج" title="التصنيفات الدراسية" description="إدارة التسلسل الدراسي: الدولة، الصف والمسار، ثم الفصل." />
    {failed && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid" style={{ marginBottom: 16 }}>
      <MutationForm action="createCountry" title="إضافة دولة" fields={[
        { name: "id", label: "معرّف الدولة", required: true, placeholder: "yemen" },
        { name: "name", label: "اسم الدولة", required: true },
        { name: "code", label: "رمز الدولة (ISO)", required: true, placeholder: "YE" },
        { name: "flag_emoji", label: "العلم", defaultValue: "🏳️" },
      ]} />
      <MutationForm action="createGrade" title="إضافة صف دراسي" fields={[
        { name: "id", label: "المعرّف", required: true, placeholder: "g12_sc" },
        { name: "name", label: "اسم الصف", required: true },
        { name: "country_id", label: "الدولة", type: "select", required: true, options: countries.map((item) => ({ value: item.id, label: item.name })) },
        { name: "track", label: "المسار", type: "select", defaultValue: "general", options: [
          { value: "general", label: "عام" }, { value: "scientific", label: "علمي" }, { value: "literary", label: "أدبي" },
        ] },
      ]} />
    </div>
    <div className="content-grid" style={{ marginBottom: 16 }}>
      <section className="card">
        <h2 className="card-title">الدول ({countries.length})</h2>
        <DataTable rows={countries} columns={[
          { key: "name", label: "الدولة" }, { key: "id", label: "المعرّف" }, { key: "code", label: "الرمز" },
          { key: "is_active", label: "الحالة", render: (row) => row.is_active ? "نشطة" : "معطّلة" },
        ]} />
      </section>
      <section className="card">
        <h2 className="card-title">الصفوف ({grades.length})</h2>
        <DataTable rows={grades} columns={[
          { key: "name", label: "الصف" }, { key: "id", label: "المعرّف" },
          { key: "country_id", label: "الدولة", render: (row) => countryNames[row.country_id] ?? row.country_id },
          { key: "track", label: "المسار" },
        ]} />
      </section>
    </div>
    <div className="content-grid">
      <MutationForm action="createSemester" title="إضافة فصل دراسي" fields={[
        { name: "id", label: "المعرّف", required: true, placeholder: "yemen_g12_sc_t1" },
        { name: "name", label: "اسم الفصل", required: true },
        { name: "grade_id", label: "الصف", type: "select", required: true, options: grades.map((item) => ({ value: item.id, label: item.name })) },
        { name: "term_number", label: "رقم الفصل (0 للسنة الكاملة)", type: "number", required: true, defaultValue: 1 },
      ]} />
      <section className="card">
        <h2 className="card-title">الفصول الدراسية ({semesters.length})</h2>
        <DataTable rows={semesters} columns={[
          { key: "name", label: "الفصل" }, { key: "id", label: "المعرّف" },
          { key: "grade_id", label: "الصف", render: (row) => gradeNames[row.grade_id] ?? row.grade_id },
          { key: "term_number", label: "الترتيب" },
        ]} />
      </section>
    </div>
  </>;
}
