import { NextResponse } from "next/server";
import { getSupabaseEnvironmentStatus } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const supabase = getSupabaseEnvironmentStatus();
  return NextResponse.json({
    status: supabase.url && supabase.publishableKey ? "ready" : "misconfigured",
    supabase,
    stripe: {
      apiKey: Boolean(process.env.STRIPE_SECRET_KEY),
      webhookSigningSecret: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      webhookNote: process.env.STRIPE_WEBHOOK_SECRET
        ? undefined
        : "Webhook event processing is disabled until a test-mode signing secret is configured.",
    },
  });
}
