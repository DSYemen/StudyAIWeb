import Link from "next/link";
import { CircleX } from "lucide-react";

export default function CheckoutCancelPage() {
  return <main className="login-screen">
    <section className="login-card" style={{ textAlign: "center" }}>
      <div className="result-icon cancelled"><CircleX size={30} /></div>
      <h1>أُلغيت عملية الدفع</h1>
      <p>لم يتم تأكيد الاشتراك من خلال هذه الجلسة. يمكنك العودة إلى التطبيق واختيار الباقة مجدداً عند رغبتك.</p>
      <Link href={process.env.NEXT_PUBLIC_STUDENT_APP_URL || "/"} className="button secondary">العودة إلى التطبيق</Link>
    </section>
  </main>;
}
