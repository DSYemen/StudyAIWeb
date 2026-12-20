"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function PlanEditor({
  plan,
}: {
  plan: {
    id: string;
    price_cents: number;
    monthly_ai_message_limit: number;
    offline_books_limit: number;
    is_active: boolean;
    is_popular: boolean;
  };
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "updatePlan", data: {
          id: plan.id,
          price_cents: Number(data.get("price_cents")),
          monthly_ai_message_limit: Number(data.get("monthly_ai_message_limit")),
          offline_books_limit: Number(data.get("offline_books_limit")),
          is_active: data.get("is_active") === "on",
          is_popular: data.get("is_popular") === "on",
        } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ الباقة.");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "تعذر حفظ الباقة.");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={save} className="form-grid" style={{ marginTop: 14 }}>
    <div className="field"><label>السعر (بالسنت)</label><input name="price_cents" type="number" min="0" defaultValue={plan.price_cents} required /></div>
    <div className="field"><label>رسائل الذكاء شهرياً (-1 بلا حد)</label><input name="monthly_ai_message_limit" type="number" min="-1" defaultValue={plan.monthly_ai_message_limit} required /></div>
    <div className="field"><label>الكتب دون اتصال (-1 بلا حد)</label><input name="offline_books_limit" type="number" min="-1" defaultValue={plan.offline_books_limit} required /></div>
    <div className="field" style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input name="is_active" type="checkbox" defaultChecked={plan.is_active} /> مفعّلة</label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input name="is_popular" type="checkbox" defaultChecked={plan.is_popular} /> شائعة</label>
    </div>
    <div className="field full"><button className="button secondary small" type="submit" disabled={pending}>{pending ? "جارٍ الحفظ..." : "حفظ الباقة"}</button>{error && <span className="form-error">{error}</span>}</div>
  </form>;
}
