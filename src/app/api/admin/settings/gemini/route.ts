import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { encryptSecret, validateEncryptionConfiguration } from "@/lib/ai/key-vault";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getSuperAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { response: NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 }) };
  const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).single();
  if (!profile || profile.status !== "active" || profile.role !== "super_admin") {
    return { response: NextResponse.json({ error: "إعدادات مفاتيح الخدمات متاحة للمشرف الأعلى فقط." }, { status: 403 }) };
  }
  return { supabase, user };
}

export async function GET() {
  try {
    const auth = await getSuperAdmin();
    if (auth.response) return auth.response;
    const { data: setting, error: settingError } = await auth.supabase.from("app_settings")
      .select("updated_at").eq("key", "gemini.api_key").maybeSingle();
    if (settingError) return NextResponse.json({ error: `تعذر قراءة حالة الإعداد: ${settingError.message}` }, { status: 500 });

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: rows, error: usageError } = await auth.supabase.from("ai_usage_logs")
      .select("operation,input_count,input_characters,succeeded,duration_ms,created_at")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(10000);
    if (usageError) return NextResponse.json({ error: `تعذر تحميل إحصاءات الاستخدام: ${usageError.message}` }, { status: 500 });
    const logs = rows ?? [];
    return NextResponse.json({
      configured: Boolean(setting) || Boolean(process.env.GEMINI_API_KEY),
      source: setting ? "database" : process.env.GEMINI_API_KEY ? "environment" : "unset",
      encryptionReady: Boolean(process.env.APP_SETTINGS_ENCRYPTION_KEY && process.env.APP_SETTINGS_ENCRYPTION_KEY.length >= 32),
      updatedAt: setting?.updated_at ?? null,
      usage: {
        periodDays: 30,
        requests: logs.length,
        inputCount: logs.reduce((sum, row) => sum + row.input_count, 0),
        inputCharacters: logs.reduce((sum, row) => sum + Number(row.input_characters), 0),
        successes: logs.filter((row) => row.succeeded).length,
        failures: logs.filter((row) => !row.succeeded).length,
        operations: {
          embeddings: logs.filter((row) => row.operation === "embedding").length,
          searches: logs.filter((row) => row.operation === "search").length,
          ocr: logs.filter((row) => row.operation === "ocr").length,
        },
        averageDurationMs: logs.length
          ? Math.round(logs.reduce((sum, row) => sum + row.duration_ms, 0) / logs.length)
          : 0,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تحميل إعدادات Gemini." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getSuperAdmin();
    if (auth.response) return auth.response;
    const input = z.object({ apiKey: z.string().trim().min(20).max(512) }).parse(await request.json());
    try {
      validateEncryptionConfiguration();
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "سر التشفير غير مضبوط." }, { status: 503 });
    }
    const startedAt = Date.now();
    try {
      const ai = new GoogleGenAI({ apiKey: input.apiKey });
      const result = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: "اختبار إعداد مفتاح Gemini",
        config: { taskType: "RETRIEVAL_QUERY", outputDimensionality: 1536 },
      });
      if ((result.embeddings?.[0]?.values?.length ?? 0) < 1536) throw new Error("invalid_embedding_dimensions");
    } catch (error) {
      const errorText = error instanceof Error ? error.message : "";
      const errorCode = /\b(401|403)\b|api.?key|unauthorized|permission/i.test(errorText) ? "invalid_credentials" : "provider_error";
      await auth.supabase.from("ai_usage_logs").insert({
        actor_id: auth.user.id,
        model: "gemini-embedding-2",
        operation: "embedding",
        input_count: 1,
        input_characters: "اختبار إعداد مفتاح Gemini".length,
        succeeded: false,
        error_code: `settings_test_${errorCode}`,
        duration_ms: Date.now() - startedAt,
      });
      return NextResponse.json({
        error: errorCode === "invalid_credentials"
          ? "رفض Gemini مفتاح API. تحقق من المفتاح وصلاحية Gemini API ثم أعد المحاولة."
          : "تعذر اختبار مفتاح Gemini حالياً. لم يتم حفظه؛ تحقق من الاتصال وإعدادات المشروع.",
      }, { status: 400 });
    }

    let encryptedKey: string;
    try {
      encryptedKey = encryptSecret(input.apiKey);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تشفير المفتاح." }, { status: 503 });
    }
    const { error } = await auth.supabase.from("app_settings").upsert({
      key: "gemini.api_key",
      value: encryptedKey,
      updated_by: auth.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" });
    if (error) return NextResponse.json({ error: `تعذر حفظ إعداد Gemini: ${error.message}` }, { status: 500 });
    await auth.supabase.from("ai_usage_logs").insert({
      actor_id: auth.user.id,
      model: "gemini-embedding-2",
      operation: "embedding",
      input_count: 1,
      input_characters: "اختبار إعداد مفتاح Gemini".length,
      succeeded: true,
      duration_ms: Date.now() - startedAt,
    });
    return NextResponse.json({ ok: true, configured: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "أدخل مفتاح Gemini صالحاً." }, { status: 400 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حفظ إعداد Gemini." }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const auth = await getSuperAdmin();
    if (auth.response) return auth.response;
    const { error } = await auth.supabase.from("app_settings").delete().eq("key", "gemini.api_key");
    if (error) return NextResponse.json({ error: `تعذر حذف مفتاح Gemini: ${error.message}` }, { status: 500 });
    return NextResponse.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حذف مفتاح Gemini." }, { status: 500 });
  }
}
