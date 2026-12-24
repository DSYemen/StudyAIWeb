"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { DataTable, SelectionCheckbox, StatusPill } from "@/components/data-table";
import { RecordEditor } from "@/components/record-editor";

type NodeRow = {
  id: string;
  book_id: string;
  country_id: string | null;
  grade_id: string | null;
  semester_id: string | null;
  title: string;
  content: string | null;
  type: string;
  page_number: number | null;
  path: string;
  is_published: boolean;
  version: number;
};

export function NodesBulkActions({
  nodes,
  books,
  countries,
  grades,
  semesters,
}: {
  nodes: NodeRow[];
  books: Array<{ id: string; name: string; grade_id: string; semester_id: string | null; subject_code: string | null }>;
  countries: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string; country_id: string }>;
  semesters: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [countryId, setCountryId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [subject, setSubject] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const bookMap = useMemo(() => Object.fromEntries(books.map((book) => [book.id, book])), [books]);
  const gradeMap = useMemo(() => Object.fromEntries(grades.map((grade) => [grade.id, grade])), [grades]);
  const countryMap = useMemo(() => Object.fromEntries(countries.map((country) => [country.id, country])), [countries]);
  const subjectOptions = useMemo(() => [...new Set(books.map((book) => book.subject_code).filter((value): value is string => Boolean(value)))].sort(), [books]);
  const gradeOptions = grades.filter((grade) => !countryId || grade.country_id === countryId);
  const filtered = nodes.filter((node) => {
    const book = bookMap[node.book_id];
    const grade = book ? gradeMap[book.grade_id] : gradeMap[node.grade_id ?? ""];
    if (countryId && grade?.country_id !== countryId) return false;
    if (gradeId && book?.grade_id !== gradeId && node.grade_id !== gradeId) return false;
    if (subject && book?.subject_code !== subject) return false;
    if (semesterId && book?.semester_id !== semesterId && node.semester_id !== semesterId) return false;
    return true;
  });

  async function run(action: "toggleNodesPublication" | "deleteNodes", isPublished = false) {
    if (!selected.length) return;
    if (action === "deleteNodes" && !window.confirm(`سيتم حذف ${selected.length} عقدة نهائياً. هل تريد المتابعة؟`)) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const data = action === "deleteNodes"
        ? { node_ids: selected }
        : { node_ids: selected, is_published: isPublished };
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تنفيذ العملية المحددة.");
      setMessage(`تم تنفيذ العملية على ${selected.length} عنصر بنجاح.`);
      setSelected([]);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "تعذر تنفيذ العملية.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="filter-grid">
      <div className="field"><label>الدولة</label><select value={countryId} onChange={(event) => { setCountryId(event.target.value); setGradeId(""); setSelected([]); }}><option value="">كل الدول</option>{countries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label>الصف</label><select value={gradeId} onChange={(event) => { setGradeId(event.target.value); setSelected([]); }}><option value="">كل الصفوف</option>{gradeOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label>المادة</label><select value={subject} onChange={(event) => { setSubject(event.target.value); setSelected([]); }}><option value="">كل المواد</option>{subjectOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      <div className="field"><label>الفصل الدراسي</label><select value={semesterId} onChange={(event) => { setSemesterId(event.target.value); setSelected([]); }}><option value="">كل الفصول</option>{semesters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
    </div>
    <div className="toolbar" style={{ alignItems: "center", flexWrap: "wrap" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12 }}>
        <SelectionCheckbox
          checked={filtered.length > 0 && filtered.every((node) => selected.includes(node.id))}
          indeterminate={selected.length > 0 && !filtered.every((node) => selected.includes(node.id))}
          onChange={(checked) => setSelected(checked ? filtered.map((node) => node.id) : [])}
          label="تحديد الكل أو إلغاء التحديد"
        />
        تحديد الكل
      </label>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        {selected.length > 0 && <button type="button" className="button secondary small" onClick={() => setSelected([])}>إلغاء التحديد ({selected.length})</button>}
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("toggleNodesPublication", true)}>نشر المحدد</button>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("toggleNodesPublication", false)}>إلغاء نشر المحدد</button>
        <button type="button" className="button secondary small" disabled={!selected.length || pending} onClick={() => run("deleteNodes")}><Trash2 size={13} />حذف المحدد</button>
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    <DataTable rows={filtered} columns={[
      { key: "select", label: "اختيار", render: (node) => <input type="checkbox" checked={selected.includes(node.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, node.id] : current.filter((id) => id !== node.id))} style={{ width: 17, height: 17 }} /> },
      { key: "title", label: "العنوان", render: (node) => <div style={{ maxWidth: 350 }}><strong>{node.title}</strong><div className="row-meta">{node.path}</div><div className="row-meta" style={{ whiteSpace: "normal" }}>{node.content?.slice(0, 220) || "—"}</div></div> },
      { key: "book_id", label: "الكتاب", render: (node) => bookMap[node.book_id]?.name ?? node.book_id },
      { key: "type", label: "النوع" },
      { key: "page_number", label: "الصفحة" },
      { key: "is_published", label: "النشر", render: (node) => <StatusPill value={node.is_published ? "published" : "draft"} /> },
      { key: "actions", label: "إجراءات", render: (node) => <RecordEditor
        action="updateNode"
        initialData={node}
        deleteAction="deleteNodes"
        deleteData={{ node_ids: [node.id] }}
        fields={[
          { name: "title", label: "العنوان", required: true },
          { name: "book_id", label: "الكتاب", type: "select", required: true, options: books.map((book) => ({ value: book.id, label: book.name })) },
          { name: "type", label: "النوع", type: "select", required: true, options: ["book", "unit", "lesson", "section", "concept", "formula", "summary", "exercise"].map((item) => ({ value: item, label: item })) },
          { name: "page_number", label: "رقم الصفحة", type: "number", required: true },
          { name: "path", label: "المسار", required: true },
          { name: "parent_id", label: "المعرّف الأب" },
          { name: "country_id", label: "الدولة", type: "select", options: [{ value: "", label: "بدون" }, ...countries.map((item) => ({ value: item.id, label: item.name }))] },
          { name: "grade_id", label: "الصف", type: "select", options: [{ value: "", label: "بدون" }, ...grades.map((item) => ({ value: item.id, label: item.name }))] },
          { name: "semester_id", label: "الفصل", type: "select", options: [{ value: "", label: "بدون" }, ...semesters.map((item) => ({ value: item.id, label: item.name }))] },
          { name: "content", label: "المحتوى", type: "textarea" },
          { name: "order_index", label: "الترتيب", type: "number", required: true },
        ]}
      /> },
    ]} />
  </>;
}
