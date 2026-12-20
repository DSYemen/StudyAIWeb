import { DataTable, DataError, StatusPill } from "@/components/data-table";
import { MutationForm, RecordAction } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function NodesPage() {
  const supabase = await createSupabaseServerClient();
  const [nodesResult, booksResult, gradesResult, countriesResult, semestersResult, unitsResult] = await Promise.all([
    supabase.from("nodes").select("id,book_id,title,content,type,page_number,path,parent_id,is_published,version").order("book_id").order("order_index").limit(200),
    supabase.from("books").select("id,name,grade_id,semester_id"),
    supabase.from("grades").select("id,name,country_id"),
    supabase.from("countries").select("id,name"),
    supabase.from("semesters").select("id,name"),
    supabase.from("units").select("id,book_id,title,semester_id").order("order_index"),
  ]);
  const nodes = nodesResult.data ?? [];
  const books = booksResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const countries = countriesResult.data ?? [];
  const semesters = semestersResult.data ?? [];
  const units = unitsResult.data ?? [];
  const bookNames = Object.fromEntries(books.map((book) => [book.id, book.name]));

  return <>
    <PageHeading eyebrow="محتوى البحث الدلالي" title="شجرة المحتوى" description="استعراض وحدات ومقاطع المناهج المنشورة والمسودات. تُنشأ المقاطع من مسار معالجة الكتب." />
    {(nodesResult.error || unitsResult.error) && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid">
      <section className="card">
        <h2 className="card-title">العقد التعليمية ({nodes.length})</h2>
        <p className="card-description">تُعرض أول 200 عقدة مرتبة حسب الكتاب. النشر متاح من شاشة الكتب بعد المراجعة.</p>
        <DataTable rows={nodes} columns={[
          { key: "title", label: "العنوان", render: (node) => <div style={{ maxWidth: 350 }}><strong>{node.title}</strong><div className="row-meta">{node.path}</div><div className="row-meta" style={{ whiteSpace: "normal" }}>{node.content?.slice(0, 220) || "—"}</div></div> },
          { key: "book_id", label: "الكتاب", render: (node) => bookNames[node.book_id] ?? node.book_id },
          { key: "type", label: "النوع" },
          { key: "page_number", label: "الصفحة" },
          { key: "version", label: "الإصدار" },
          { key: "is_published", label: "النشر", render: (node) => <div style={{ display: "flex", gap: 7, alignItems: "center" }}><StatusPill value={node.is_published ? "published" : "draft"} /><RecordAction action="toggleNodePublication" data={{ node_id: node.id, is_published: !node.is_published }} label={node.is_published ? "إلغاء النشر" : "نشر"} confirmMessage="تغيير حالة هذا المقطع سيرفع إصدار الكتاب ليكتشفه تطبيق Android. متابعة؟" /></div> },
        ]} />
      </section>
      <MutationForm action="createNode" title="إضافة عقدة تعليمية" fields={[
        { name: "id", label: "المعرّف", required: true, placeholder: "phy_12_u1_c1" },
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
        { name: "id", label: "معرّف الوحدة", required: true, placeholder: "phy_12_u3" },
        { name: "title", label: "عنوان الوحدة", required: true },
        { name: "book_id", label: "الكتاب", type: "select", required: true, options: books.map((book) => ({ value: book.id, label: book.name })) },
        { name: "semester_id", label: "الفصل (اختياري)", type: "select", options: semesters.map((item) => ({ value: item.id, label: item.name })) },
        { name: "order_index", label: "ترتيب الوحدة", type: "number", defaultValue: 0 },
        { name: "description", label: "الوصف", type: "textarea", full: true },
      ]} />
      <MutationForm action="createLesson" title="إضافة درس إلى وحدة" fields={[
        { name: "id", label: "معرّف الدرس", required: true, placeholder: "phy_12_u3_l1" },
        { name: "title", label: "عنوان الدرس", required: true },
        { name: "unit_id", label: "الوحدة", type: "select", required: true, options: units.map((item) => ({ value: item.id, label: `${item.title} — ${item.book_id}` })) },
        { name: "page_number", label: "رقم الصفحة", type: "number", required: true, defaultValue: 1 },
        { name: "order_index", label: "ترتيب الدرس", type: "number", defaultValue: 0 },
        { name: "content", label: "محتوى الدرس", type: "textarea", required: true, full: true },
        { name: "summary", label: "ملخص", type: "textarea", full: true },
      ]} />
    </div>
  </>;
}
