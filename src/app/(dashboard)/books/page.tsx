import { DataError } from "@/components/data-table";
import { MutationForm } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { requireStaff } from "@/lib/auth";
import { BooksBulkActions } from "@/components/books-bulk-actions";

export default async function BooksPage() {
  const { supabase, profile } = await requireStaff();
  const [booksResult, gradesResult, semestersResult, jobsResult, countriesResult] = await Promise.all([
    supabase.from("books").select("id,grade_id,semester_id,name,subject_code,academic_year,version,is_published").order("name"),
    supabase.from("grades").select("id,name,country_id").order("sort_order"),
    supabase.from("semesters").select("id,name,grade_id").order("sort_order"),
    supabase.from("curriculum_ingestion_jobs").select("id,book_id,status,total_chunks,processed_chunks,error_message,created_at").order("created_at", { ascending: false }).limit(500),
    supabase.from("countries").select("id,name").order("sort_order"),
  ]);
  const books = booksResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const semesters = semestersResult.data ?? [];
  const countries = countriesResult.data ?? [];
  const gradeNames = Object.fromEntries(grades.map((grade) => [grade.id, grade.name]));
  const semesterNames = Object.fromEntries(semesters.map((semester) => [semester.id, semester.name]));

  return <>
    <PageHeading eyebrow="المحتوى التعليمي" title="المواد الدراسية والكتب" description="إدارة المواد الدراسية ككتب مرتبطة بالدولة والصف والفصل، وإعداد محتوى البحث الدلالي ومراجعة النشر." />
    {(booksResult.error || gradesResult.error || semestersResult.error) && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid">
      <section className="card">
        <BooksBulkActions
          books={books}
          gradeNames={gradeNames}
          semesterNames={semesterNames}
          jobs={jobsResult.data ?? []}
          canPublish={profile.role !== "editor"}
          countries={countries}
          grades={grades}
        />
      </section>
      <MutationForm action="createBook" title="إضافة كتاب" fields={[
        { name: "id", label: "معرّف الكتاب (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "name", label: "اسم الكتاب", required: true },
        { name: "grade_id", label: "الصف", type: "select", required: true, options: grades.map((grade) => ({ value: grade.id, label: grade.name })) },
        { name: "semester_id", label: "الفصل الدراسي", type: "select", options: semesters.map((semester) => ({ value: semester.id, label: `${semester.name} — ${gradeNames[semester.grade_id] ?? ""}` })) },
        { name: "subject_code", label: "رمز المادة", placeholder: "PHY" },
        { name: "academic_year", label: "العام الدراسي", defaultValue: "2025-2026" },
      ]} buttonLabel="إنشاء مسودة" />
    </div>
    <div className="callout" style={{ marginTop: 16 }}>الكتاب أو المادة هو السجل الذي يجمع المنهج والمقاطع. لا يختلف استيراد Markdown عنه؛ فهو يرسل ملفاً .md إلى الكتاب المحدد ويقسمه إلى مقاطع مسودة للمراجعة. يمكن رفع PDF/DOCX من صفحة الكتاب، وMarkdown فقط من صفحة استيراد المناهج.</div>
  </>;
}
