"use client";

import { useFormStatus } from "react-dom";
import { LockKeyhole, Mail } from "lucide-react";
import { signIn } from "@/app/actions";

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button className="button" type="submit" style={{ width: "100%", marginTop: 8 }} disabled={pending || disabled}>
    {pending ? "جارٍ التحقق..." : "تسجيل الدخول"}
  </button>;
}

export function LoginForm({ error, disabled = false }: { error?: string; disabled?: boolean }) {
  const messages: Record<string, string> = {
    missing: "أدخل البريد الإلكتروني وكلمة المرور.",
    invalid: "بيانات الدخول غير صحيحة.",
    unauthorized: "هذا الحساب غير مخوّل للوصول إلى بوابة الإدارة.",
  };
  return (
    <form action={signIn}>
      <div className="field" style={{ marginBottom: 15 }}>
        <label htmlFor="email">البريد الإلكتروني</label>
        <div style={{ position: "relative" }}>
          <Mail size={16} style={{ position: "absolute", right: 12, top: 12, color: "#89938c" }} />
          <input id="email" name="email" type="email" autoComplete="username" required disabled={disabled} placeholder="admin@example.com" style={{ paddingRight: 38 }} />
        </div>
      </div>
      <div className="field" style={{ marginBottom: 17 }}>
        <label htmlFor="password">كلمة المرور</label>
        <div style={{ position: "relative" }}>
          <LockKeyhole size={16} style={{ position: "absolute", right: 12, top: 12, color: "#89938c" }} />
          <input id="password" name="password" type="password" autoComplete="current-password" required disabled={disabled} style={{ paddingRight: 38 }} />
        </div>
      </div>
      {error && <div role="alert" className="form-error" style={{ marginBottom: 12 }}>{messages[error] ?? "تعذر تسجيل الدخول."}</div>}
      <SubmitButton disabled={disabled} />
    </form>
  );
}
