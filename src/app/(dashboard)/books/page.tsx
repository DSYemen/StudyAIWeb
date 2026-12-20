import Link from "next/link";
import { ArrowUpLeft, FileUp } from "lucide-react";
import { DataTable, DataError, StatusPill } from "@/components/data-table";
import { MutationForm, RecordAction } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { requireStaff } from "@/lib/auth";

export default async function BooksPage() {
  const { supabase, profile } = await requireStaff();
  const [booksResult, gradesResult, semestersResult] = await Promise.all([
    supabase.from("books").select("id,grade_id,semester_id,name,subject_code,academic_year,version,is_published").order("name"),
    supabase.from("grades").select("id,name").order("sort_order"),
    supabase.from("semesters").select("id,name,grade_id").order("sort_order"),
  ]);
  const books = booksResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const semesters = semestersResult.data ?? [];
  const gradeNames = Object.fromEntries(grades.map((grade) => [grade.id, grade.name]));
  const semesterNames = Object.fromEntries(semesters.map((semester) => [semester.id, semester.name]));

  return <>
    <PageHeading eyebrow="المحتوى التعليمي" title="الكتب والمناهج" description="إدارة إصدارات الكتب، حالة النشر، ومعالجة الملفات لاستخدامها في البحث الدلالي." />
    {(booksResult.error || gradesResult.error || semestersResult.error) && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid">
      <section className="card">
        <div className="toolbar">
          <div><h2 className="card-title">قائمة الكتب ({books.length})</h2><p className="card-description">تحديث النسخة عند النشر يُعلم تطبيق Android بتغييرات المنهج.</p></div>
        </div>
        <DataTable rows={books} columns={[
          { key: "name", label: "اسم الكتاب", render: (book) => <div><strong>{book.name}</strong><div className="row-meta">{book.subject_code || "—"} · {book.academic_year || "—"}</div></div> },
          { key: "grade_id", label: "الصف", render: (book) => gradeNames[book.grade_id] ?? book.grade_id },
          { key: "semester_id", label: "الفصل", render: (book) => book.semester_id ? semesterNames[book.semester_id] ?? book.semester_id : "—" },
          { key: "version", label: "الإصدار" },
          { key: "is_published", label: "النشر", render: (book) => <StatusPill value={book.is_published ? "published" : "draft"} /> },
          { key: "actions", label: "إجراءات", render: (book) => <div style={{ display: "flex", gap: 7 }}>
            <Link href={`/books/${encodeURIComponent(book.id)}/ingest`} className="button secondary small"><FileUp size={13} />معالجة</Link>
            {profile.role !== "editor" && <RecordAction action="toggleBookPublication" data={{ book_id: book.id, is_published: !book.is_published }} label={book.is_published ? "إلغاء النشر" : "نشر"} confirmMessage={book.is_published ? "سيُخفى هذا الكتاب عن التطبيق. متابعة؟" : "سيُرفع إصدار الكتاب ويصبح متاحاً للتطبيق. لا تظهر إلا المقاطع المنشورة بعد مراجعتها. متابعة؟"} />}
          </div> },
        ]} />
      </section>
      <MutationForm action="createBook" title="إضافة كتاب" fields={[
        { name: "id", label: "معرّف الكتاب", required: true, placeholder: "phy_12" },
        { name: "name", label: "اسم الكتاب", required: true },
        { name: "grade_id", label: "الصف", type: "select", required: true, options: grades.map((grade) => ({ value: grade.id, label: grade.name })) },
        { name: "semester_id", label: "الفصل الدراسي", type: "select", options: semesters.map((semester) => ({ value: semester.id, label: `${semester.name} — ${gradeNames[semester.grade_id] ?? ""}` })) },
        { name: "subject_code", label: "رمز المادة", placeholder: "PHY" },
        { name: "academic_year", label: "العام الدراسي", defaultValue: "2025-2026" },
      ]} buttonLabel="إنشاء مسودة" />
    </div>
    <div className="callout" style={{ marginTop: 16 }}>يتم إنشاء الكتب الجديدة كمسودات. ارفع الملف وعالجه ثم راجع المقاطع قبل النشر.</div>
  </>;
}
