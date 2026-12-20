"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileJson2 } from "lucide-react";

export function QuestionImport() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/admin/questions/import", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر استيراد الأسئلة.");
      setMessage(`تم استيراد ${result.inserted} سؤالاً كمسودات للمراجعة.`);
      setFile(null);
      router.refresh();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "تعذر استيراد الأسئلة.");
    } finally {
      setPending(false);
    }
  }

  return <section className="card">
    <h2 className="card-title">استيراد دفعة أسئلة</h2>
    <p className="card-description">JSON أو CSV حتى 5MB، وبحد أقصى 500 سؤال في الملف. جميع الأسئلة المستوردة تبدأ كمسودات.</p>
    <form onSubmit={submit} style={{ marginTop: 16 }}>
      <div className="field">
        <label htmlFor="question-file">ملف الأسئلة</label>
        <input id="question-file" type="file" accept=".json,.csv,application/json,text/csv" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </div>
      <button className="button" type="submit" disabled={!file || pending} style={{ marginTop: 13 }}><FileJson2 size={15} />{pending ? "جارٍ الاستيراد..." : "استيراد للمراجعة"}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    </form>
  </section>;
}
