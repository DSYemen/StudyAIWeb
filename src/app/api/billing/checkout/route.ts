import Stripe from "stripe";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const checkoutSchema = z.object({ planId: z.string().trim().min(2).max(80) });

export async function POST(request: Request) {
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    const stripeSecret = process.env.STRIPE_SECRET_KEY;
    if (!appUrl || !stripeSecret) {
      return NextResponse.json({ error: "تهيئة رابط التطبيق أو Stripe غير مكتملة." }, { status: 503 });
    }
    const appOrigin = new URL(appUrl);
    if (appOrigin.protocol !== "https:" && appOrigin.hostname !== "localhost" && appOrigin.hostname !== "127.0.0.1") {
      return NextResponse.json({ error: "يجب استخدام HTTPS في إعداد NEXT_PUBLIC_APP_URL." }, { status: 503 });
    }

    const supabase = await createSupabaseServerClient();
    const authorization = request.headers.get("authorization");
    const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearerToken && request.headers.get("origin") !== appOrigin.origin) {
      return NextResponse.json({ error: "مصدر الطلب غير مسموح." }, { status: 403 });
    }
    const { data: { user }, error: authError } = await supabase.auth.getUser(bearerToken);
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول لبدء الاشتراك." }, { status: 401 });
    const { data: profile, error: profileError } = await supabase.from("profiles")
      .select("status").eq("id", user.id).single();
    if (profileError || !profile || profile.status !== "active") {
      return NextResponse.json({ error: "الحساب غير نشط ولا يمكنه بدء اشتراك." }, { status: 403 });
    }

    await enforceRateLimit(user.id, "billing-checkout", 5, "1 h");
    const idempotencyKey = request.headers.get("idempotency-key");
    if (!idempotencyKey || !z.string().uuid().safeParse(idempotencyKey).success) {
      return NextResponse.json({ error: "أرسل مفتاح Idempotency-Key صالحاً (UUID)." }, { status: 400 });
    }
    const body = checkoutSchema.parse(await request.json());
    const { data: plan, error: planError } = await supabase.from("subscription_plans")
      .select("id,name_ar,description_ar,billing_cycle,price_cents,currency,stripe_price_id,is_active")
      .eq("id", body.planId).single();
    if (planError || !plan) return NextResponse.json({ error: "الباقة المحددة غير موجودة." }, { status: 404 });
    if (!plan.is_active || plan.price_cents <= 0
      || !["monthly", "semester", "yearly"].includes(plan.billing_cycle)) {
      return NextResponse.json({ error: "هذه الباقة لا تدعم الدفع عبر Stripe." }, { status: 400 });
    }

    const stripe = new Stripe(stripeSecret);
    const metadata = { user_id: user.id, plan_id: plan.id };
    const recurring = plan.billing_cycle === "yearly"
      ? { interval: "year" as const }
      : { interval: "month" as const, interval_count: plan.billing_cycle === "semester" ? 6 : 1 };
    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = plan.stripe_price_id
      ? { price: plan.stripe_price_id, quantity: 1 }
      : {
          price_data: {
            currency: plan.currency.toLowerCase(),
            unit_amount: plan.price_cents,
            recurring,
            product_data: { name: plan.name_ar, description: plan.description_ar },
          },
          quantity: 1,
        };
    if (plan.stripe_price_id) {
      const savedPrice = await stripe.prices.retrieve(plan.stripe_price_id);
      const expectedInterval = plan.billing_cycle === "yearly" ? "year" : "month";
      const expectedIntervalCount = plan.billing_cycle === "semester" ? 6 : 1;
      if (!savedPrice.active || savedPrice.type !== "recurring"
        || savedPrice.currency !== plan.currency.toLowerCase()
        || savedPrice.unit_amount !== plan.price_cents
        || savedPrice.recurring?.interval !== expectedInterval
        || (savedPrice.recurring.interval_count ?? 1) !== expectedIntervalCount) {
        return NextResponse.json({ error: "سعر Stripe غير نشط أو لا يطابق سعر ومدة الباقة في قاعدة البيانات." }, { status: 409 });
      }
    }
    const { data: priorSubscription, error: subscriptionLookupError } = await supabase.from("user_subscriptions")
      .select("provider_customer_id").eq("user_id", user.id).eq("provider", "stripe")
      .not("provider_customer_id", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (subscriptionLookupError) throw new Error(`تعذر قراءة حساب Stripe الحالي: ${subscriptionLookupError.message}`);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [lineItem],
      ...(priorSubscription?.provider_customer_id
        ? { customer: priorSubscription.provider_customer_id }
        : user.email ? { customer_email: user.email } : {}),
      client_reference_id: user.id,
      metadata,
      subscription_data: { metadata },
      allow_promotion_codes: true,
      success_url: `${appOrigin.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appOrigin.origin}/checkout/cancel`,
    }, { idempotencyKey: `checkout_${user.id}_${idempotencyKey}` });

    if (!session.url) throw new Error("لم يُرجع Stripe رابطاً صالحاً لإتمام الدفع.");
    return NextResponse.json({ checkoutUrl: session.url });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "البيانات المدخلة غير صالحة." }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "تعذر إنشاء جلسة الدفع.";
    const status = message.includes("Upstash") ? 503 : message.includes("تجاوز حد") ? 429 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
