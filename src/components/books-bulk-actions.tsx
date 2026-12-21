"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Layers3 } from "lucide-react";
import Link from "next/link";
import { DataTable, StatusPill } from "@/components/data-table";
import { RecordAction } from "@/components/mutation-form";

type Book = {
  id: string;
  grade_id: string;
  semester_id: string | null;
  name: string;
  subject_code: string | null;
  academic_year: string | null;
  version: number;
  is_published: boolean;
};

type Job = {
  id: string;
  book_id: string;
  status: string;
  processed_chunks: number;
  total_chunks: number;
  error_message: string | null;
  created_at: string;
};

export function BooksBulkActions({
  books,
  gradeNames,
  semesterNames,
  jobs,
  canPublish,
}: {
  books: Book[];
  gradeNames: Record<string, string>;
  semesterNames: Record<string, string>;
  jobs: Job[];
  canPublish: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const latestJobByBook = useMemo(() => {
    const map = new Map<string, Job>();
    for (const job of jobs) if (!map.has(job.book_id)) map.set(job.book_id, job);
    return map;
  }, [jobs]);

  function toggleSelected(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function toggleBooks(isPublished: boolean) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "toggleBooksPublication", data: { book_ids: selected, is_published: isPublished } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تنفيذ العملية المحددة.");
      setMessage(`تم تحديث ${selected.length} كتاباً بنجاح.`);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "تعذر تنفيذ العملية.");
    } finally {
      setPending(false);
    }
  }

  async function processSelected() {
    setPending(true);
    setError("");
    setMessage("");
    let completed = 0;
    try {
      for (const bookId of selected) {
        const job = latestJobByBook.get(bookId);
        if (!job) throw new Error(`لا توجد مهمة معالجة مسجلة للكتاب ${books.find((book) => book.id === bookId)?.name ?? bookId}.`);
        let continueProcessing = true;
        while (continueProcessing) {
          const response = await fetch("/api/admin/ingest-book/process", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jobId: job.id }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "تعذرت معالجة أحد الكتب.");
          continueProcessing = Boolean(result.continueProcessing);
          setMessage(`جارٍ معالجة الكتب المحددة: أكملت ${completed} من ${selected.length}، والمقاطع ${result.processedChunks}/${result.totalChunks}.`);
          if (continueProcessing) await new Promise((resolve) => setTimeout(resolve, 300));
        }
        completed++;
      }
      setMessage(`اكتملت معالجة ${completed} كتاباً بنجاح. راجع المقاطع قبل النشر.`);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "تعذرت معالجة الكتب المحددة.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="toolbar" style={{ alignItems: "center", flexWrap: "wrap" }}>
      <div>
        <h2 className="card-title">قائمة الكتب ({books.length})</h2>
        <p className="card-description">حدّد كتاباً أو أكثر لتنفيذ العملية دفعة واحدة.</p>
      </div>
      <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={books.length > 0 && selected.length === books.length}
            onChange={(event) => setSelected(event.target.checked ? books.map((book) => book.id) : [])}
            style={{ width: 17, height: 17 }}
          />
          تحديد الكل
        </label>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={processSelected}>
          <Layers3 size={13} />معالجة المحدد
        </button>
        {canPublish && <>
          <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => toggleBooks(true)}>نشر المحدد</button>
          <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => toggleBooks(false)}>إلغاء نشر المحدد</button>
        </>}
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    <DataTable
      rows={books}
      columns={[
        { key: "select", label: "اختيار", render: (book) => <input type="checkbox" checked={selected.includes(book.id)} onChange={() => toggleSelected(book.id)} style={{ width: 17, height: 17 }} /> },
        { key: "name", label: "اسم الكتاب", render: (book) => <div><strong>{book.name}</strong><div className="row-meta">{book.subject_code || "—"} · {book.academic_year || "—"}</div></div> },
        { key: "grade_id", label: "الصف", render: (book) => gradeNames[book.grade_id] ?? book.grade_id },
        { key: "semester_id", label: "الفصل", render: (book) => book.semester_id ? semesterNames[book.semester_id] ?? book.semester_id : "—" },
        { key: "version", label: "الإصدار" },
        { key: "is_published", label: "النشر", render: (book) => <StatusPill value={book.is_published ? "published" : "draft"} /> },
        { key: "actions", label: "إجراءات", render: (book) => <div style={{ display: "flex", gap: 7 }}>
          <Link href={`/books/${encodeURIComponent(book.id)}/ingest`} className="button secondary small"><FileUp size={13} />معالجة</Link>
          {canPublish && <RecordAction action="toggleBookPublication" data={{ book_id: book.id, is_published: !book.is_published }} label={book.is_published ? "إلغاء النشر" : "نشر"} confirmMessage={book.is_published ? "سيُخفى هذا الكتاب عن التطبيق. متابعة؟" : "سيُرفع إصدار الكتاب ويصبح متاحاً للتطبيق. لا تظهر إلا المقاطع المنشورة بعد المراجعة. متابعة؟"} />}
        </div> },
      ]}
    />
  </>;
}
