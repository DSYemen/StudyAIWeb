import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BookIngestion } from "@/components/book-ingestion";
import { PageHeading } from "@/components/page-heading";
import { DataError } from "@/components/data-table";
import { requireStaff } from "@/lib/auth";

export default async function IngestBookPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const { supabase } = await requireStaff();
  const [{ data: book, error }, { data: jobs, error: jobsError }] = await Promise.all([
    supabase.from("books").select("id,name,grade_id,semester_id,version,is_published").eq("id", bookId).maybeSingle(),
    supabase.from("curriculum_ingestion_jobs").select("id,status,total_chunks,processed_chunks,error_message,created_at")
      .eq("book_id", bookId).order("created_at", { ascending: false }).limit(10),
  ]);
  if (!book) return <><PageHeading title="الكتاب غير موجود" description="تحقق من معرّف الكتاب أو ارجع إلى قائمة الكتب." /><DataError message={error?.message ?? "لا يوجد كتاب بهذا المعرّف."} /></>;

  return <>
    <Link href="/books" className="button secondary small" style={{ marginBottom: 17 }}><ArrowRight size={14} />العودة للكتب</Link>
    <PageHeading eyebrow={`الإصدار الحالي ${book.version}${book.is_published ? " · منشور" : " · مسودة"}`} title={`معالجة: ${book.name}`} description="ارفع ملف المصدر، راقب مهمة الاستخراج والتقطيع والتضمين، ثم راجع النتائج قبل النشر." />
    {jobsError && <div style={{ marginBottom: 14 }}><DataError /></div>}
    <BookIngestion bookId={book.id} initialJobs={jobs ?? []} />
  </>;
}
