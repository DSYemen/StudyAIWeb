"use client";

import { useState } from "react";
import { Search } from "lucide-react";

type SearchHit = {
  id: string;
  title: string;
  content: string | null;
  page_number: number | null;
  path: string;
  similarity: number;
};

export function SearchTester({
  countries,
  grades,
  semesters,
}: {
  countries: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string; country_id: string }>;
  semesters: Array<{ id: string; name: string; grade_id: string | null }>;
}) {
  const [query, setQuery] = useState("");
  const [countryId, setCountryId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/search-test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, countryId: countryId || null, gradeId: gradeId || null, semesterId: semesterId || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تنفيذ البحث.");
      setHits(result.hits);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "تعذر تنفيذ البحث.");
    } finally {
      setPending(false);
    }
  }
  const gradeOptions = grades.filter((grade) => !countryId || grade.country_id === countryId);
  const semesterOptions = semesters.filter((semester) => !gradeId || semester.grade_id === null || semester.grade_id === gradeId);

  return <div className="content-grid">
    <section className="card">
      <h2 className="card-title">اختبر استرجاع المحتوى</h2>
      <p className="card-description">يستخدم الاختبار Gemini Retrieval Query ثم يستدعي match_curriculum_embeddings بأبعاد 1536.</p>
      <form onSubmit={search} style={{ marginTop: 16, display: "grid", gap: 12 }}>
        <div className="field"><label htmlFor="query">سؤال البحث</label><textarea id="query" value={query} onChange={(event) => setQuery(event.target.value)} required minLength={2} maxLength={1000} placeholder="مثال: كيف نحسب كمية التحرك؟" /></div>
        <div className="field"><label htmlFor="country">الدولة (اختياري)</label><select id="country" value={countryId} onChange={(event) => { setCountryId(event.target.value); setGradeId(""); setSemesterId(""); }}><option value="">كل الدول</option>{countries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div className="field"><label htmlFor="grade">الصف (اختياري)</label><select id="grade" value={gradeId} onChange={(event) => { setGradeId(event.target.value); setSemesterId(""); }}><option value="">كل الصفوف</option>{gradeOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div className="field"><label htmlFor="semester">الفصل (اختياري)</label><select id="semester" value={semesterId} onChange={(event) => setSemesterId(event.target.value)}><option value="">كل الفصول</option>{semesterOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <button className="button" type="submit" disabled={pending}><Search size={15} />{pending ? "جارٍ البحث..." : "اختبار البحث الدلالي"}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
    <section className="card">
      <h2 className="card-title">النتائج ({hits.length})</h2>
      {hits.length ? hits.map((hit) => <article className="list-row" key={hit.id} style={{ alignItems: "flex-start" }}>
        <div><div className="row-title">{hit.title}</div><div className="row-meta">صفحة {hit.page_number ?? "—"} · {hit.path}</div><p style={{ fontSize: 12, lineHeight: 1.8, color: "#59655d", marginBottom: 0 }}>{hit.content?.slice(0, 500)}</p></div>
        <span className="pill">{Math.round(hit.similarity * 100)}%</span>
      </article>) : <div className="empty-state">أدخل سؤالاً لتقييم نتائج البحث قبل نشر المحتوى.</div>}
    </section>
  </div>;
}
