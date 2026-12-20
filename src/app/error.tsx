"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="login-screen">
      <section className="login-card" role="alert">
        <h1>تعذر تحميل الصفحة</h1>
        <p>حدث خطأ في الخادم. تأكد من متغيرات Supabase وبيئة النشر، ثم أعد المحاولة.</p>
        <button className="button" type="button" onClick={reset}>إعادة التحميل</button>
      </section>
    </main>
  );
}
