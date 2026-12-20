import { CircleX } from "lucide-react";

export default function CheckoutCancelPage() {
  return <main className="login-screen">
    <section className="login-card" style={{ textAlign: "center" }}>
      <div className="result-icon cancelled"><CircleX size={30} /></div>
      <h1>أُلغيت عملية الدفع</h1>
      <p>لم يتم تأكيد الاشتراك. يمكنك إغلاق هذه الصفحة والعودة إلى تطبيق الموبايل لاختيار الباقة مجدداً عند رغبتك.</p>
    </section>
  </main>;
}
