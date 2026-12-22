"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Save, Trash2, X } from "lucide-react";

export type EditableField = {
  name: string;
  label: string;
  type?: "text" | "number" | "select" | "textarea" | "checkbox";
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
};

export function RecordEditor({
  action,
  initialData,
  fields,
  deleteAction,
  deleteData,
  deleteLabel = "حذف",
}: {
  action: string;
  initialData: Record<string, string | number | boolean | null>;
  fields: EditableField[];
  deleteAction?: string;
  deleteData?: Record<string, string | number | boolean | string[]>;
  deleteLabel?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState(() => Object.fromEntries(
    Object.entries(initialData).map(([key, value]) => [key, value ?? ""]),
  ));
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data: values }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ التعديل.");
      setOpen(false);
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "تعذر حفظ التعديل.");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!deleteAction || !deleteData) return;
    if (!window.confirm("سيتم حذف السجل نهائياً. قد يؤدي حذف عنصر رئيسي إلى حذف العناصر التابعة له. متابعة؟")) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: deleteAction, data: deleteData }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حذف السجل.");
      router.refresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "تعذر حذف السجل.");
    } finally {
      setPending(false);
    }
  }

  return <div style={{ display: "grid", gap: 7 }}>
    <div style={{ display: "flex", gap: 6 }}>
      <button type="button" className="button secondary small" onClick={() => setOpen((current) => !current)} disabled={pending}>
        {open ? <X size={13} /> : <Pencil size={13} />}{open ? "إلغاء" : "تعديل"}
      </button>
      {deleteAction && <button type="button" className="button secondary small" onClick={remove} disabled={pending}><Trash2 size={13} />{deleteLabel}</button>}
    </div>
    {open && <form onSubmit={save} className="card" style={{ minWidth: 250, padding: 12, display: "grid", gap: 9 }}>
      {fields.map((field) => (
        <div className="field" key={field.name}>
          <label htmlFor={`edit-${String(initialData.id ?? initialData.node_id ?? initialData.question_id)}-${field.name}`}>{field.label}</label>
          {field.type === "select" ? (
            <select
              id={`edit-${String(initialData.id ?? initialData.node_id ?? initialData.question_id)}-${field.name}`}
              required={field.required}
              value={String(values[field.name] ?? "")}
              onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
            >
              <option value="">اختر...</option>
              {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          ) : field.type === "textarea" ? (
            <textarea
              id={`edit-${String(initialData.id ?? initialData.node_id ?? initialData.question_id)}-${field.name}`}
              required={field.required}
              value={String(values[field.name] ?? "")}
              onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
            />
          ) : field.type === "checkbox" ? (
            <input
              id={`edit-${String(initialData.id ?? initialData.node_id ?? initialData.question_id)}-${field.name}`}
              type="checkbox"
              checked={Boolean(values[field.name])}
              onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked }))}
              style={{ width: 18, minHeight: 18, accentColor: "#237a52" }}
            />
          ) : (
            <input
              id={`edit-${String(initialData.id ?? initialData.node_id ?? initialData.question_id)}-${field.name}`}
              type={field.type ?? "text"}
              required={field.required}
              value={String(values[field.name] ?? "")}
              onChange={(event) => setValues((current) => ({
                ...current,
                [field.name]: field.type === "number" ? Number(event.target.value) : event.target.value,
              }))}
            />
          )}
        </div>
      ))}
      <button className="button small" type="submit" disabled={pending}><Save size={13} />{pending ? "جارٍ الحفظ..." : "حفظ التعديل"}</button>
    </form>}
    {error && <span className="form-error" role="alert">{error}</span>}
  </div>;
}
