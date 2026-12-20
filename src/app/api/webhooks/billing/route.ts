import Stripe from "stripe";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function asId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") return value.id;
  return null;
}

function addCycle(start: Date, cycle: string) {
  const end = new Date(start);
  if (cycle === "monthly") end.setMonth(end.getMonth() + 1);
  else if (cycle === "semester") end.setMonth(end.getMonth() + 6);
  else if (cycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else if (cycle === "lifetime") end.setFullYear(end.getFullYear() + 100);
  else end.setMonth(end.getMonth() + 1);
  return end;
}

export async function POST(request: Request) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!stripeSecret || !webhookSecret) return NextResponse.json({ error: "تهيئة Stripe Webhook غير مكتملة." }, { status: 503 });
  if (!signature) return NextResponse.json({ error: "توقيع Stripe مفقود." }, { status: 400 });

  let event: Stripe.Event;
  try {
    const stripe = new Stripe(stripeSecret);
    event = stripe.webhooks.constructEvent(await request.text(), signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "توقيع Stripe غير صالح." }, { status: 400 });
  }

  if (event.type !== "invoice.paid") return NextResponse.json({ received: true });

  try {
    const invoice = event.data.object as Stripe.Invoice;
    const metadata = invoice.metadata ?? {};
    const subscriptionMetadata = invoice.parent?.subscription_details?.metadata ?? {};
    const userId = metadata.user_id ?? subscriptionMetadata.user_id;
    const planId = metadata.plan_id ?? subscriptionMetadata.plan_id;
    if (!userId || !planId) return NextResponse.json({ error: "بيانات user_id وplan_id مطلوبة في Metadata للفاتورة." }, { status: 422 });

    const supabase = createSupabaseAdminClient();
    const [{ data: profile, error: profileError }, { data: plan, error: planError }] = await Promise.all([
      supabase.from("profiles").select("id").eq("id", userId).single(),
      supabase.from("subscription_plans").select("id,billing_cycle,currency").eq("id", planId).single(),
    ]);
    if (profileError || !profile || planError || !plan) throw new Error("تعذر العثور على المستخدم أو الباقة المرتبطة بالدفعة.");

    const firstLinePeriod = invoice.lines.data[0]?.period;
    const periodStart = firstLinePeriod?.start ? new Date(firstLinePeriod.start * 1000) : new Date();
    const periodEnd = firstLinePeriod?.end ? new Date(firstLinePeriod.end * 1000) : addCycle(periodStart, plan.billing_cycle);
    const subscriptionId = asId(invoice.parent?.subscription_details?.subscription);
    const providerSubscriptionId = subscriptionId ?? `invoice:${invoice.id}`;
    const { data: subscription, error: subscriptionError } = await supabase.from("user_subscriptions").upsert({
      user_id: userId,
      plan_id: plan.id,
      status: "active",
      provider: "stripe",
      provider_customer_id: asId(invoice.customer),
      provider_subscription_id: providerSubscriptionId,
      current_period_start: periodStart.toISOString(),
      current_period_end: periodEnd.toISOString(),
      metadata: { stripe_invoice_id: invoice.id, stripe_event_id: event.id },
    }, { onConflict: "provider_subscription_id" }).select("id").single();
    if (subscriptionError || !subscription) throw new Error(`تعذر تفعيل الاشتراك: ${subscriptionError?.message ?? "لا يوجد سجل."}`);

    const amount = invoice.amount_paid;
    const currency = invoice.currency.toUpperCase();
    const invoiceItems = invoice.lines.data.map((line) => ({
      description: line.description ?? "اشتراك مساعد دراستي",
      quantity: line.quantity ?? 1,
      amount_cents: line.amount,
    }));
    const { data: savedInvoice, error: invoiceError } = await supabase.from("invoices").insert({
      user_id: userId,
      subscription_id: subscription.id,
      plan_id: plan.id,
      status: "paid",
      subtotal_cents: invoice.subtotal,
      discount_cents: (invoice.total_discount_amounts ?? []).reduce((sum, discount) => sum + discount.amount, 0),
      tax_cents: (invoice.total_taxes ?? []).reduce((sum, tax) => sum + tax.amount, 0),
      total_cents: amount,
      currency,
      provider: "stripe",
      provider_invoice_id: invoice.id,
      hosted_invoice_url: invoice.hosted_invoice_url,
      invoice_pdf_url: invoice.invoice_pdf,
      line_items: invoiceItems,
      issued_at: new Date(invoice.created * 1000).toISOString(),
      paid_at: new Date().toISOString(),
    }).select("id").single();
    let invoiceRowId = savedInvoice?.id;
    if (invoiceError?.code === "23505") {
      const { data: existingInvoice, error: existingInvoiceError } = await supabase.from("invoices")
        .select("id").eq("provider_invoice_id", invoice.id).single();
      if (existingInvoiceError || !existingInvoice) {
        throw new Error(`تعذر استعادة الفاتورة المسجلة مسبقاً: ${existingInvoiceError?.message ?? "لا يوجد سجل."}`);
      }
      invoiceRowId = existingInvoice.id;
    } else if (invoiceError || !savedInvoice) {
      throw new Error(`تعذر حفظ الفاتورة: ${invoiceError?.message ?? "لا يوجد سجل."}`);
    }

    if (!invoiceRowId) throw new Error("تعذر تحديد معرّف الفاتورة المحفوظة.");
    const paymentIntentId = asId((invoice as Stripe.Invoice & { payment_intent?: string | Stripe.PaymentIntent | null }).payment_intent);
    const { data: existingTransaction, error: transactionLookupError } = await supabase.from("payment_transactions")
      .select("id").eq("invoice_id", invoiceRowId).maybeSingle();
    if (transactionLookupError) throw new Error(`تعذر التحقق من سجل الدفع: ${transactionLookupError.message}`);
    if (existingTransaction) return NextResponse.json({ received: true, duplicate: true });
    const { error: transactionError } = await supabase.from("payment_transactions").insert({
      invoice_id: invoiceRowId,
      user_id: userId,
      amount_cents: amount,
      currency,
      payment_method: "card",
      status: "succeeded",
      provider: "stripe",
      provider_payment_intent_id: paymentIntentId,
      raw_webhook_payload: { event_id: event.id, event_type: event.type, invoice_id: invoice.id },
    });
    if (transactionError?.code === "23505") {
      const { data: concurrentTransaction, error: concurrentLookupError } = await supabase.from("payment_transactions")
        .select("id").eq("invoice_id", invoiceRowId).maybeSingle();
      if (concurrentLookupError || !concurrentTransaction) {
        throw new Error(`تعذر إكمال سجل الدفع: ${transactionError.message}`);
      }
    } else if (transactionError) {
      throw new Error(`تم تسجيل الفاتورة لكن تعذر تسجيل العملية المالية: ${transactionError.message}`);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe billing webhook processing failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر معالجة إشعار الدفع." }, { status: 500 });
  }
}
