import { DataError } from "@/components/data-table";
import { MutationForm } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NodesBulkActions } from "@/components/nodes-bulk-actions";
import { CurriculumRecordManager } from "@/components/curriculum-record-manager";

export default async function NodesPage() {
  const supabase = await createSupabaseServerClient();
  const [nodesResult, booksResult, gradesResult, countriesResult, semestersResult, unitsResult, lessonsResult] = await Promise.all([
    supabase.from("nodes").select("id,book_id,country_id,grade_id,semester_id,title,content,type,page_number,path,parent_id,is_published,version").order("book_id").order("order_index").limit(500),
    supabase.from("books").select("id,name,grade_id,semester_id,subject_code"),
    supabase.from("grades").select("id,name,country_id"),
    supabase.from("countries").select("id,name"),
    supabase.from("semesters").select("id,name"),
    supabase.from("units").select("id,book_id,title,semester_id,description,order_index,is_active").order("order_index").limit(500),
    supabase.from("lessons").select("id,unit_id,title,content,summary,page_number,order_index,is_active").order("order_index").limit(500),
  ]);
  const nodes = nodesResult.data ?? [];
  const books = booksResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const countries = countriesResult.data ?? [];
  const semesters = semestersResult.data ?? [];
  const units = unitsResult.data ?? [];
  const lessons = lessonsResult.data ?? [];

  return <>
    <PageHeading eyebrow="محتوى البحث الدلالي" title="شجرة المحتوى" description="استعراض وحدات ومقاطع المناهج المنشورة والمسودات. تُنشأ المقاطع من مسار معالجة الكتب." />
    {(nodesResult.error || unitsResult.error || lessonsResult.error) && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid">
      <section className="card">
        <h2 className="card-title">العقد التعليمية ({nodes.length})</h2>
        <p className="card-description">فلتر حسب الدولة والصف والمادة والفصل، وحدد عدة عقد لتنفيذ النشر أو الحذف دفعة واحدة.</p>
        <NodesBulkActions nodes={nodes} books={books} countries={countries} grades={grades} semesters={semesters} />
      </section>
      <MutationForm action="createNode" title="إضافة عقدة تعليمية" fields={[
        { name: "id", label: "المعرّف (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "title", label: "العنوان", required: true },
        { name: "book_id", label: "الكتاب", type: "select", required: true, options: books.map((book) => ({ value: book.id, label: book.name })) },
        { name: "type", label: "النوع", type: "select", required: true, defaultValue: "lesson", options: ["book", "unit", "lesson", "section", "concept", "formula", "summary", "exercise"].map((item) => ({ value: item, label: item })) },
        { name: "page_number", label: "رقم الصفحة", type: "number", required: true, defaultValue: 1 },
        { name: "path", label: "مسار العقدة", required: true, placeholder: "/phy_12/u1/c1", full: true },
        { name: "content", label: "المحتوى", type: "textarea", full: true },
        { name: "parent_id", label: "المعرّف الأب (اختياري)" },
        { name: "country_id", label: "الدولة", type: "select", options: countries.map((item) => ({ value: item.id, label: item.name })) },
        { name: "grade_id", label: "الصف", type: "select", options: grades.map((item) => ({ value: item.id, label: item.name })) },
        { name: "semester_id", label: "الفصل", type: "select", options: semesters.map((item) => ({ value: item.id, label: item.name })) },
      ]} />
    </div>
    <div className="content-grid" style={{ marginTop: 16 }}>
      <MutationForm action="createUnit" title="إضافة وحدة إلى كتاب" fields={[
        { name: "id", label: "معرّف الوحدة (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "title", label: "عنوان الوحدة", required: true },
        { name: "book_id", label: "الكتاب", type: "select", required: true, options: books.map((book) => ({ value: book.id, label: book.name })) },
        { name: "semester_id", label: "الفصل (اختياري)", type: "select", options: semesters.map((item) => ({ value: item.id, label: item.name })) },
        { name: "order_index", label: "ترتيب الوحدة", type: "number", defaultValue: 0 },
        { name: "description", label: "الوصف", type: "textarea", full: true },
      ]} />
      <MutationForm action="createLesson" title="إضافة درس إلى وحدة" fields={[
        { name: "id", label: "معرّف الدرس (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "title", label: "عنوان الدرس", required: true },
        { name: "unit_id", label: "الوحدة", type: "select", required: true, options: units.map((item) => ({ value: item.id, label: `${item.title} — ${item.book_id}` })) },
        { name: "page_number", label: "رقم الصفحة", type: "number", required: true, defaultValue: 1 },
        { name: "order_index", label: "ترتيب الدرس", type: "number", defaultValue: 0 },
        { name: "content", label: "محتوى الدرس", type: "textarea", required: true, full: true },
        { name: "summary", label: "ملخص", type: "textarea", full: true },
      ]} />
    </div>
    <CurriculumRecordManager units={units} lessons={lessons} books={books} semesters={semesters} />
  </>;
}
