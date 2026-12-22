import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export function validateEncryptionConfiguration() {
  const secret = process.env.APP_SETTINGS_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) {
    throw new Error("يلزم ضبط APP_SETTINGS_ENCRYPTION_KEY بقيمة سرية لا تقل عن 32 حرفاً لتخزين مفتاح Gemini بأمان.");
  }
  return secret;
}

function encryptionKey() {
  const secret = validateEncryptionConfiguration();
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

function decryptSecret(value: string) {
  const [version, ivText, tagText, ciphertextText] = value.split(":");
  if (version !== "v1" || !ivText || !tagText || !ciphertextText) {
    throw new Error("صيغة مفتاح Gemini المشفر غير صالحة.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export async function resolveGeminiApiKey(supabase?: SupabaseClient) {
  if (supabase) {
    const { data, error } = await supabase.from("app_settings")
      .select("value").eq("key", "gemini.api_key").maybeSingle();
    if (error) throw new Error(`تعذر قراءة إعداد Gemini: ${error.message}`);
    if (data?.value) return decryptSecret(data.value);
  }
  const envKey = process.env.GEMINI_API_KEY;
  if (envKey) return envKey;
  throw new Error("لم يتم إعداد مفتاح Gemini. أضفه من صفحة الإعدادات أو اضبط GEMINI_API_KEY.");
}

export async function recordAiUsage(
  supabase: SupabaseClient,
  usage: {
    actorId: string;
    operation: "embedding" | "search" | "ocr";
    inputCount: number;
    inputCharacters: number;
    succeeded: boolean;
    errorCode?: string | null;
    durationMs: number;
  },
) {
  const { error } = await supabase.from("ai_usage_logs").insert({
    actor_id: usage.actorId,
    model: usage.operation === "ocr" ? "gemini-2.5-flash" : "gemini-embedding-2",
    operation: usage.operation,
    input_count: usage.inputCount,
    input_characters: usage.inputCharacters,
    succeeded: usage.succeeded,
    error_code: usage.errorCode?.slice(0, 100) ?? null,
    duration_ms: usage.durationMs,
  });
  if (error) console.error("Failed to record AI usage", error);
}

export function classifyAiError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/quota|rate.?limit|429|resource_exhausted/i.test(message)) return "quota";
  if (/401|403|unauthorized|permission|api.?key/i.test(message)) return "credentials";
  if (/dimension|embedding|invalid.?argument|invalid.?input|malformed/i.test(message)) return "invalid_input";
  if (/timeout|temporar|503|502|504|network|fetch/i.test(message)) return "transient_provider";
  return "provider_error";
}
