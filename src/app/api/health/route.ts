import { NextResponse } from "next/server";
import { getSupabaseEnvironmentStatus } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const supabase = getSupabaseEnvironmentStatus();
  return NextResponse.json({
    status: supabase.url && supabase.publishableKey ? "ready" : "misconfigured",
    supabase,
  });
}
