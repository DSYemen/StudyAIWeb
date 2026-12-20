import Link from "next/link";
import { CircleCheck } from "lucide-react";

export default function CheckoutSuccessPage() {
  return <main className="login-screen">
    <section className="login-card" style={{ textAlign: "center" }}>
      <div className="result-icon success"><CircleCheck size={30} /></div>
      <h1>تم استلام نتيجة الدفع</h1>
      <p>يُحدّث الاشتراك ويُصدر سجل الفاتورة بعد التحقق من إشعار Stripe. قد يستغرق ظهور التغيير لحظات؛ لا تعاود الدفع.</p>
      <Link href={process.env.NEXT_PUBLIC_STUDENT_APP_URL || "/"} className="button secondary">العودة إلى التطبيق</Link>
    </section>
  </main>;
}
