import { CircleCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export default function CheckoutSuccessPage() {
  const webhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET);
  return <main className="login-screen">
    <section className="login-card" style={{ textAlign: "center" }}>
      <div className="result-icon success"><CircleCheck size={30} /></div>
      <h1>تم استلام نتيجة الدفع</h1>
      <p>ارجع إلى تطبيق الموبايل للتحقق من حالة اشتراكك. لا تعاود الدفع إذا لم يظهر التحديث فوراً.</p>
      {webhookConfigured
        ? <p>يُفعّل الاشتراك ويُصدر سجل الفاتورة بعد التحقق من إشعار Stripe، وقد يستغرق ذلك لحظات.</p>
        : <div className="callout" role="status">الدفع التجريبي مُفعّل، لكن تزامن الاشتراكات مع التطبيق ينتظر إعداد Stripe webhook في وضع الاختبار وإضافة سر التوقيع إلى Vercel.</div>}
    </section>
  </main>;
}
