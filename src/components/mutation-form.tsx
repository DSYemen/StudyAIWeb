"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

export type FormField = {
  name: string;
  label: string;
  type?: "text" | "number" | "email" | "select" | "textarea" | "checkbox";
  required?: boolean;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: string | number | boolean;
  full?: boolean;
};

export function MutationForm({
  action,
  title,
  fields,
  buttonLabel = "إضافة",
}: {
  action: string;
  title: string;
  fields: FormField[];
  buttonLabel?: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setMessage("");
    setPending(true);
    try {
      const formData = new FormData(form);
      const data: Record<string, string | number | boolean> = {};
      fields.forEach((field) => {
        const value = formData.get(field.name);
        if (field.type === "checkbox") data[field.name] = value === "on";
        else if (field.type === "number") data[field.name] = value ? Number(value) : 0;
        else data[field.name] = String(value ?? "").trim();
      });
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ البيانات.");
      setMessage("تم حفظ التغييرات بنجاح.");
      form.reset();
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "تعذر حفظ البيانات.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      <form onSubmit={submit} style={{ marginTop: 16 }}>
        <div className="form-grid">
          {fields.map((field) => (
            <div className={`field${field.full ? " full" : ""}`} key={field.name}>
              <label htmlFor={`${action}-${field.name}`}>{field.label}</label>
              {field.type === "select" ? (
                <select id={`${action}-${field.name}`} name={field.name} required={field.required} defaultValue={String(field.defaultValue ?? "")}>
                  <option value="">اختر...</option>
                  {field.options?.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                </select>
              ) : field.type === "textarea" ? (
                <textarea id={`${action}-${field.name}`} name={field.name} required={field.required} placeholder={field.placeholder} defaultValue={String(field.defaultValue ?? "")} />
              ) : field.type === "checkbox" ? (
                <input id={`${action}-${field.name}`} name={field.name} type="checkbox" defaultChecked={Boolean(field.defaultValue)} style={{ width: 18, minHeight: 18, accentColor: "#237a52" }} />
              ) : (
                <input id={`${action}-${field.name}`} name={field.name} type={field.type ?? "text"} required={field.required} placeholder={field.placeholder} defaultValue={String(field.defaultValue ?? "")} />
              )}
            </div>
          ))}
        </div>
        <div className="form-footer"><button className="button" type="submit" disabled={pending}><Plus size={15} />{pending ? "جارٍ الحفظ..." : buttonLabel}</button></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
      </form>
    </section>
  );
}

export function RecordAction({
  action,
  data,
  label,
  confirmMessage,
  secondary = true,
}: {
  action: string;
  data: Record<string, string | number | boolean>;
  label: string;
  confirmMessage?: string;
  secondary?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تنفيذ العملية.");
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "تعذر تنفيذ العملية.");
    } finally {
      setPending(false);
    }
  }
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
    <button className={`button small${secondary ? " secondary" : ""}`} onClick={run} disabled={pending}>{pending ? "..." : label}</button>
    {error && <span className="form-error">{error}</span>}
  </span>;
}
