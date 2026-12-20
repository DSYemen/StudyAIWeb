"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function UserAccessEditor({
  userId,
  initialRole,
  initialStatus,
  allowSuperAdmin,
}: {
  userId: string;
  initialRole: string;
  initialStatus: string;
  allowSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [role, setRole] = useState(initialRole);
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const roles = ["student", "teacher", "editor", ...(allowSuperAdmin ? ["admin", "super_admin"] : [initialRole].filter((role) => role === "admin" || role === "super_admin"))];

  async function save() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/records", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "updateUserAccess", data: { user_id: userId, role, status } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ الصلاحيات.");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "تعذر حفظ الصلاحيات.");
    } finally {
      setPending(false);
    }
  }

  return <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
    <select aria-label="دور المستخدم" value={role} onChange={(event) => setRole(event.target.value)} className="search-input" style={{ maxWidth: 130, padding: "7px 8px" }}>
      {roles.map((item) => <option key={item} value={item}>{item}</option>)}
    </select>
    <select aria-label="حالة المستخدم" value={status} onChange={(event) => setStatus(event.target.value)} className="search-input" style={{ maxWidth: 115, padding: "7px 8px" }}>
      {["active", "suspended", "deleted"].map((item) => <option key={item} value={item}>{item}</option>)}
    </select>
    <button className="button secondary small" onClick={save} disabled={pending}>{pending ? "..." : "حفظ"}</button>
    {error && <span className="form-error">{error}</span>}
  </div>;
}
