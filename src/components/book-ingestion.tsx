"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Play } from "lucide-react";

type Job = { id: string; status: string; processed_chunks: number; total_chunks: number; error_message: string | null };

export function BookIngestion({
  bookId,
  initialJobs,
  semesterId,
  markdownOnly = false,
}: {
  bookId: string;
  initialJobs: Job[];
  semesterId?: string;
  markdownOnly?: boolean;
}) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState(initialJobs);
  const [dragActive, setDragActive] = useState(false);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!files.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let uploaded = 0;
      for (const file of files) {
        const data = new FormData();
        data.set("file", file);
        data.set("bookId", bookId);
        if (semesterId) data.set("semesterId", semesterId);
        const response = await fetch("/api/admin/ingest-book", { method: "POST", body: data });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? `تعذر رفع الملف ${file.name}.`);
        uploaded++;
        setMessage(`تم رفع ${uploaded} من ${files.length} ملفاً، والملف الحالي قيد المعالجة.`);
        setJobs((current) => [
          { id: result.jobId, status: "queued", processed_chunks: 0, total_chunks: 0, error_message: null },
          ...current.filter((job) => job.id !== result.jobId),
        ]);
        await process(result.jobId);
      }
      setFiles([]);
      router.refresh();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "تعذر رفع الكتاب.");
    } finally {
      setBusy(false);
    }
  }

  async function process(jobId: string) {
    setBusy(true);
    setError("");
    try {
      let result: { totalChunks: number; processedChunks: number; continueProcessing: boolean; failedChunks?: number; error?: string } = {
        totalChunks: 0,
        processedChunks: 0,
        continueProcessing: true,
      };
      do {
        const response = await fetch("/api/admin/ingest-book/process", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId }),
        });
        result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذرت معالجة الملف.");
        setJobs((current) => current.map((job) => job.id === jobId
          ? {
            ...job,
            status: result!.continueProcessing ? "embedding" : "completed",
            processed_chunks: result!.processedChunks,
            total_chunks: result!.totalChunks,
            error_message: result!.failedChunks
              ? `اكتملت مع ${result!.failedChunks} مقطعاً محفوظاً كمسودة دون تضمين.`
              : null,
          }
          : job));
        if (result.continueProcessing) {
          setMessage(`جارٍ استكمال المعالجة: ${result.processedChunks} من ${result.totalChunks} مقطعاً.`);
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      } while (result.continueProcessing);
      setMessage(result.failedChunks
        ? `اكتملت معالجة ${result.totalChunks} مقطعاً، مع ${result.failedChunks} مقطعاً محفوظاً كمسودة للمراجعة دون تضمين.`
        : `اكتملت المعالجة وإنشاء ${result.totalChunks} مقطعاً. راجع المحتوى قبل النشر.`);
      router.refresh();
    } catch (processError) {
      setError(processError instanceof Error ? processError.message : "تعذرت معالجة الملف.");
      setJobs((current) => current.map((job) => job.id === jobId
        ? { ...job, status: "failed", error_message: processError instanceof Error ? processError.message : "تعذرت معالجة الملف." }
        : job));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <div style={{ display: "grid", gap: 16 }}>
    <section className="card">
      <h2 className="card-title">رفع كتاب ومعالجته</h2>
      <p className="card-description">
        {markdownOnly
          ? "ملفات Markdown (.md أو .markdown) بحد أقصى 50MB. تُحفظ المقاطع والتضمينات كمسودات للمراجعة."
          : "PDF أو DOCX أو Markdown (.md/.markdown)، بحد أقصى 50MB. يحافظ الاستيراد من Markdown على العناوين والبنية؛ يبدأ المحتوى كمسودة ولا يُنشر تلقائياً."}
      </p>
      <form onSubmit={upload} style={{ marginTop: 16 }}>
        <div
          className={`field${dragActive ? " drag-active" : ""}`}
          onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            setFiles(Array.from(event.dataTransfer.files ?? []).slice(0, 20));
          }}
        >
          <label htmlFor="book-file">ملف الكتاب</label>
          <input
            id="book-file"
            type="file"
            accept={markdownOnly ? ".md,.markdown,text/markdown,text/plain" : ".pdf,.docx,.md,.markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"}
            required
            multiple
            onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 20))}
          />
        </div>
        <button className="button" type="submit" disabled={!files.length || busy} style={{ marginTop: 14 }}>
          <FileUp size={15} />{busy ? "جارٍ العمل..." : `رفع ومعالجة ${files.length || ""} ملفاً`}
        </button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    </section>
    <section className="card">
      <h2 className="card-title">سجل المعالجة</h2>
      {jobs.length ? jobs.map((job) => (
        <div key={job.id} className="list-row">
          <div style={{ minWidth: 0 }}>
            <div className="row-title" style={{ direction: "ltr", textAlign: "right", overflow: "hidden", textOverflow: "ellipsis" }}>{job.id}</div>
            <div className="row-meta">المقاطع: {job.processed_chunks} / {job.total_chunks}</div>
            {job.error_message && <div className="form-error">{job.error_message}</div>}
          </div>
          {job.status === "failed" || job.status === "queued" ? (
            <button type="button" className="button secondary small" onClick={() => process(job.id)} disabled={busy}><Play size={13} />إعادة المحاولة</button>
          ) : <span className={`pill${job.status === "completed" ? "" : " orange"}`}>{job.status}</span>}
        </div>
      )) : <div className="empty-state">لم تُسجل أي عمليات معالجة لهذا الكتاب.</div>}
    </section>
    <div className="callout">النصوص تُقسّم إلى مقاطع متداخلة، ثم تُولّد لها تضمينات Gemini بدقة 1536 بُعداً وتُحفظ في جدول nodes على دفعات قابلة للاستئناف.</div>
  </div>;
}
