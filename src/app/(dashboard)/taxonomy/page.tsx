import { DataTable, DataError } from "@/components/data-table";
import { MutationForm } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { RecordAction } from "@/components/mutation-form";
import { RecordEditor } from "@/components/record-editor";

export default async function TaxonomyPage() {
  const supabase = await createSupabaseServerClient();
  const [countriesResult, gradesResult, semestersResult] = await Promise.all([
    supabase.from("countries").select("id,name,code,is_active,sort_order").order("sort_order"),
    supabase.from("grades").select("id,country_id,name,track,sort_order,is_active").order("sort_order"),
    supabase.from("semesters").select("id,term_number,name,is_active,sort_order").order("sort_order"),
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
        { name: "id", label: "معرّف الدولة (اختياري)", placeholder: "يُنشأ تلقائياً عند تركه فارغاً" },
        { name: "name", label: "اسم الدولة", required: true },
        { name: "code", label: "رمز الدولة (ISO)", required: true, placeholder: "YE" },
        { name: "flag_emoji", label: "العلم", defaultValue: "🏳️" },
      ]} />
      <MutationForm action="createGrade" title="إضافة صف دراسي" fields={[
        { name: "id", label: "المعرّف (اختياري)", placeholder: "يُنشأ تلقائياً" },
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
          { key: "actions", label: "إجراءات", render: (row) => <div style={{ display: "grid", gap: 6 }}>
            <RecordEditor action="updateCountry" initialData={row} deleteAction="deleteCountry" deleteData={{ id: row.id }} fields={[
              { name: "name", label: "اسم الدولة", required: true },
              { name: "code", label: "رمز الدولة", required: true },
              { name: "flag_emoji", label: "العلم" },
              { name: "sort_order", label: "الترتيب", type: "number", required: true },
              { name: "is_active", label: "نشطة", type: "checkbox" },
            ]} />
            <RecordAction action="toggleCountryActive" data={{ id: row.id, is_active: !row.is_active }} label={row.is_active ? "تعطيل" : "تنشيط"} />
          </div> },
        ]} />
      </section>
      <section className="card">
        <h2 className="card-title">الصفوف ({grades.length})</h2>
        <DataTable rows={grades} columns={[
          { key: "name", label: "الصف" }, { key: "id", label: "المعرّف" },
          { key: "country_id", label: "الدولة", render: (row) => countryNames[row.country_id] ?? row.country_id },
          { key: "track", label: "المسار" },
          { key: "actions", label: "إجراءات", render: (row) => <div style={{ display: "grid", gap: 6 }}>
            <RecordEditor action="updateGrade" initialData={row} deleteAction="deleteGrade" deleteData={{ id: row.id }} fields={[
              { name: "name", label: "اسم الصف", required: true },
              { name: "country_id", label: "الدولة", type: "select", required: true, options: countries.map((item) => ({ value: item.id, label: item.name })) },
              { name: "track", label: "المسار", type: "select", options: [{ value: "general", label: "عام" }, { value: "scientific", label: "علمي" }, { value: "literary", label: "أدبي" }] },
              { name: "sort_order", label: "الترتيب", type: "number", required: true },
              { name: "is_active", label: "نشط", type: "checkbox" },
            ]} />
            <RecordAction action="toggleGradeActive" data={{ id: row.id, is_active: !row.is_active }} label={row.is_active ? "تعطيل" : "تنشيط"} />
          </div> },
        ]} />
      </section>
    </div>
    <div className="content-grid">
      <MutationForm action="createSemester" title="إضافة فصل دراسي" fields={[
        { name: "id", label: "المعرّف (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "name", label: "اسم الفصل", required: true },
        { name: "term_number", label: "رقم الفصل (0 للسنة الكاملة)", type: "number", required: true, defaultValue: 1 },
      ]} />
      <section className="card">
        <h2 className="card-title">الفصول الدراسية ({semesters.length})</h2>
        <DataTable rows={semesters} columns={[
          { key: "name", label: "الفصل" }, { key: "id", label: "المعرّف" },
          { key: "term_number", label: "الترتيب" },
          { key: "is_active", label: "الحالة", render: (row) => row.is_active ? "نشط" : "معطّل" },
          { key: "actions", label: "إجراءات", render: (row) => <div style={{ display: "grid", gap: 6 }}>
            <RecordEditor action="updateSemester" initialData={row} deleteAction="deleteSemester" deleteData={{ id: row.id }} fields={[
              { name: "name", label: "اسم الفصل", required: true },
              { name: "term_number", label: "رقم الفصل", type: "number", required: true },
              { name: "sort_order", label: "الترتيب", type: "number", required: true },
              { name: "is_active", label: "نشط", type: "checkbox" },
            ]} />
            <RecordAction action="toggleSemesterActive" data={{ id: row.id, is_active: !row.is_active }} label={row.is_active ? "تعطيل" : "تنشيط"} />
          </div> },
        ]} />
      </section>
    </div>
  </>;
}
