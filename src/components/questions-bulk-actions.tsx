"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { DataTable, SelectionCheckbox, StatusPill } from "@/components/data-table";
import { RecordEditor } from "@/components/record-editor";

type QuestionItem = {
  id: string;
  question_text: string;
  subject_id: string;
  section_id: string;
  country_id: string | null;
  grade_id: string | null;
  semester_id: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  explanation: string;
  year: string;
  difficulty: string;
  is_published: boolean;
  correct_answer: number;
};

export function QuestionsBulkActions({
  items,
  countries,
  grades,
  semesters,
  subjects,
  sections,
}: {
  items: QuestionItem[];
  countries: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string; country_id: string }>;
  semesters: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  sections: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const [countryId, setCountryId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const gradeOptions = grades.filter((grade) => !countryId || grade.country_id === countryId);
  const subjectNames = useMemo(() => Object.fromEntries(subjects.map((subject) => [subject.id, subject.name])), [subjects]);
  const sectionNames = useMemo(() => Object.fromEntries(sections.map((section) => [section.id, section.title])), [sections]);
  const filtered = items.filter((item) =>
    (!countryId || item.country_id === countryId)
    && (!gradeId || item.grade_id === gradeId)
    && (!subjectId || item.subject_id === subjectId)
    && (!semesterId || item.semester_id === semesterId)
  );

  async function run(action: "toggleQuestionsPublication" | "deleteQuestions", isPublished = false) {
    if (!selected.length) return;
    if (action === "deleteQuestions" && !window.confirm(`سيتم حذف ${selected.length} سؤالاً نهائياً. هل تريد المتابعة؟`)) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const data = action === "deleteQuestions"
        ? { question_ids: selected }
        : { question_ids: selected, is_published: isPublished };
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تنفيذ العملية المحددة.");
      setMessage(`تم تنفيذ العملية على ${selected.length} سؤالاً بنجاح.`);
      setSelected([]);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "تعذر تنفيذ العملية.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <h2 className="card-title">الأسئلة ({filtered.length})</h2>
    <div className="filter-grid">
      <div className="field"><label>الدولة</label><select value={countryId} onChange={(event) => { setCountryId(event.target.value); setGradeId(""); setSelected([]); }}><option value="">كل الدول</option>{countries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label>الصف</label><select value={gradeId} onChange={(event) => { setGradeId(event.target.value); setSelected([]); }}><option value="">كل الصفوف</option>{gradeOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label>المادة</label><select value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setSelected([]); }}><option value="">كل المواد</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label>الفصل الدراسي</label><select value={semesterId} onChange={(event) => { setSemesterId(event.target.value); setSelected([]); }}><option value="">كل الفصول</option>{semesters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
    </div>
    <div className="toolbar" style={{ alignItems: "center", flexWrap: "wrap" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12 }}>
        <SelectionCheckbox
          checked={filtered.length > 0 && filtered.every((item) => selected.includes(item.id))}
          indeterminate={selected.length > 0 && !filtered.every((item) => selected.includes(item.id))}
          onChange={(checked) => setSelected(checked ? filtered.map((item) => item.id) : [])}
          label="تحديد الكل أو إلغاء التحديد"
        />تحديد الكل
      </label>
      {selected.length > 0 && <button type="button" className="button secondary small" onClick={() => setSelected([])}>إلغاء التحديد ({selected.length})</button>}
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("toggleQuestionsPublication", true)}>نشر المحدد</button>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("toggleQuestionsPublication", false)}>إلغاء نشر المحدد</button>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("deleteQuestions")}><Trash2 size={13} />حذف المحدد</button>
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    <DataTable rows={filtered} columns={[
      { key: "select", label: "اختيار", render: (item) => <input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} style={{ width: 17, height: 17 }} /> },
      { key: "question_text", label: "السؤال", render: (item) => <div style={{ maxWidth: 430 }}><strong>{item.question_text}</strong><div className="row-meta">{subjectNames[item.subject_id] ?? item.subject_id} · {sectionNames[item.section_id] ?? item.section_id}</div></div> },
      { key: "year", label: "السنة" },
      { key: "difficulty", label: "الصعوبة" },
      { key: "correct_answer", label: "الإجابة", render: (item) => ["أ", "ب", "ج", "د"][item.correct_answer] },
      { key: "is_published", label: "الحالة", render: (item) => <StatusPill value={item.is_published ? "published" : "draft"} /> },
      { key: "actions", label: "إجراءات", render: (item) => <RecordEditor
        action="updateQuestion"
        initialData={item}
        deleteAction="deleteQuestions"
        deleteData={{ question_ids: [item.id] }}
        fields={[
          { name: "question_text", label: "نص السؤال", type: "textarea", required: true },
          { name: "section_id", label: "القسم", type: "select", required: true, options: sections.map((entry) => ({ value: entry.id, label: entry.title })) },
          { name: "subject_id", label: "المادة", type: "select", required: true, options: subjects.map((entry) => ({ value: entry.id, label: entry.name })) },
          { name: "country_id", label: "الدولة", type: "select", required: true, options: countries.map((entry) => ({ value: entry.id, label: entry.name })) },
          { name: "grade_id", label: "الصف", type: "select", required: true, options: grades.map((entry) => ({ value: entry.id, label: entry.name })) },
          { name: "semester_id", label: "الفصل", type: "select", options: [{ value: "", label: "بدون" }, ...semesters.map((entry) => ({ value: entry.id, label: entry.name }))] },
          { name: "option_a", label: "الخيار أ", required: true },
          { name: "option_b", label: "الخيار ب", required: true },
          { name: "option_c", label: "الخيار ج", required: true },
          { name: "option_d", label: "الخيار د", required: true },
          { name: "correct_answer", label: "الإجابة الصحيحة (0-3)", type: "number", required: true },
          { name: "explanation", label: "الشرح", type: "textarea" },
          { name: "year", label: "السنة", required: true },
          { name: "difficulty", label: "الصعوبة", type: "select", required: true, options: ["easy", "medium", "hard"].map((value) => ({ value, label: value })) },
          { name: "is_ministerial", label: "وزاري", type: "checkbox" },
          { name: "is_published", label: "منشور", type: "checkbox" },
        ]}
      /> },
    ]} />
  </>;
}
