"use client";

import { useEffect, useState } from "react";
import { KeyRound, RefreshCw, Save, Trash2 } from "lucide-react";

type Usage = {
  periodDays: number;
  requests: number;
  inputCount: number;
  inputCharacters: number;
  successes: number;
  failures: number;
  operations: { embeddings: number; searches: number; ocr: number };
  averageDurationMs: number;
};

type SettingsState = { configured: boolean; source: "database" | "environment" | "unset"; encryptionReady: boolean; updatedAt: string | null; usage: Usage };

const emptyUsage: Usage = {
  periodDays: 30,
  requests: 0,
  inputCount: 0,
  inputCharacters: 0,
  successes: 0,
  failures: 0,
  operations: { embeddings: 0, searches: 0, ocr: 0 },
  averageDurationMs: 0,
};

export function GeminiSettings() {
  const [settings, setSettings] = useState<SettingsState>({ configured: false, source: "unset", encryptionReady: false, updatedAt: null, usage: emptyUsage });
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings/gemini", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل الإعدادات.");
      setSettings(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "تعذر تحميل إعدادات Gemini.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/settings/gemini", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ المفتاح.");
      setApiKey("");
      setMessage("تم اختبار المفتاح وتشفيره وحفظه بنجاح.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "تعذر حفظ مفتاح Gemini.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("سيُحذف المفتاح المشفر من قاعدة البيانات. متابعة؟")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/settings/gemini", { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حذف المفتاح.");
      setMessage(result.configured
        ? "حُذف المفتاح المحفوظ. سيُستخدم مفتاح البيئة GEMINI_API_KEY كبديل."
        : "تم حذف المفتاح المحفوظ.");
      await load();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "تعذر حذف مفتاح Gemini.");
    } finally {
      setBusy(false);
    }
  }

  const number = new Intl.NumberFormat("ar");
  return <div style={{ display: "grid", gap: 16 }}>
    <section className="card">
      <div className="toolbar">
        <div>
          <h2 className="card-title">مفتاح Gemini API</h2>
          <p className="card-description">مفتاح مركزي يستخدمه التطبيق للتضمينات والبحث ومعالجة OCR. لا يُعرض المفتاح بعد حفظه.</p>
        </div>
        <span className={`pill${settings.configured ? "" : " gray"}`}>{settings.configured ? "مفتاح محفوظ" : "غير مضبوط"}</span>
      </div>
      {settings.source === "environment" && <p className="row-meta">المصدر الحالي متغير البيئة GEMINI_API_KEY؛ احفظ مفتاحاً من هنا لتغييره ديناميكياً.</p>}
      {!settings.encryptionReady && <p className="form-error">أضف APP_SETTINGS_ENCRYPTION_KEY إلى أسرار الخادم (32 حرفاً على الأقل) قبل حفظ مفاتيح جديدة.</p>}
      {settings.updatedAt && <p className="row-meta">آخر تحديث: {new Date(settings.updatedAt).toLocaleString("ar")}</p>}
      <form onSubmit={save} style={{ marginTop: 16, display: "grid", gap: 12 }}>
        <div className="field">
          <label htmlFor="gemini-key">مفتاح API الجديد</label>
          <input
            id="gemini-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            autoComplete="new-password"
            placeholder={settings.configured ? "اتركه فارغاً للإبقاء على المفتاح الحالي" : "أدخل مفتاح Gemini API"}
            minLength={20}
            maxLength={512}
          />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="button" type="submit" disabled={busy || !settings.encryptionReady || apiKey.trim().length < 20}>
            <Save size={15} />{busy ? "جارٍ الاختبار والحفظ..." : "اختبار المفتاح وحفظه"}
          </button>
          <button className="button secondary" type="button" onClick={load} disabled={loading || busy}><RefreshCw size={14} />تحديث الإحصاءات</button>
          {settings.configured && <button className="button secondary" type="button" onClick={remove} disabled={busy}><Trash2 size={14} />حذف المفتاح</button>}
        </div>
      </form>
      <div className="callout" style={{ marginTop: 14 }}>
        <KeyRound size={15} style={{ verticalAlign: "middle", marginLeft: 7 }} />
        يُشفّر المفتاح باستخدام AES-256-GCM قبل تخزينه. يلزم إعداد سر الخادم APP_SETTINGS_ENCRYPTION_KEY مرة واحدة؛ لا تستخدم مفتاح Gemini نفسه لهذا الغرض.
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p style={{ color: "#237a52", fontSize: 12 }} role="status">{message}</p>}
    </section>

    <section className="card">
      <h2 className="card-title">استخدام الذكاء الاصطناعي — آخر 30 يوماً</h2>
      <p className="card-description">إحصاءات تشغيلية من طلبات التطبيق، وليست قياساً لفاتورة Google أو رصيد الحصة الرسمي.</p>
      {loading ? <div className="empty-state">جارٍ تحميل الإحصاءات...</div> : <div className="stats-grid" style={{ marginTop: 14 }}>
        <div className="card stat-card"><span className="stat-label">الطلبات</span><strong className="stat-value">{number.format(settings.usage.requests)}</strong></div>
        <div className="card stat-card"><span className="stat-label">المدخلات</span><strong className="stat-value">{number.format(settings.usage.inputCount)}</strong></div>
        <div className="card stat-card"><span className="stat-label">أحرف المدخلات</span><strong className="stat-value">{number.format(settings.usage.inputCharacters)}</strong></div>
        <div className="card stat-card"><span className="stat-label">نجاح / فشل</span><strong className="stat-value">{number.format(settings.usage.successes)} / {number.format(settings.usage.failures)}</strong></div>
        <div className="card stat-card"><span className="stat-label">التضمينات</span><strong className="stat-value">{number.format(settings.usage.operations.embeddings)}</strong></div>
        <div className="card stat-card"><span className="stat-label">البحث / OCR</span><strong className="stat-value">{number.format(settings.usage.operations.searches)} / {number.format(settings.usage.operations.ocr)}</strong></div>
        <div className="card stat-card"><span className="stat-label">متوسط زمن الطلب</span><strong className="stat-value">{number.format(settings.usage.averageDurationMs)} ms</strong></div>
      </div>}
    </section>
  </div>;
}
