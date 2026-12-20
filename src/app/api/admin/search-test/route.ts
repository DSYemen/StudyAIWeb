import { NextResponse } from "next/server";
import { z } from "zod";
import { generateEmbedding } from "@/lib/ai/embeddings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
const inputSchema = z.object({
  query: z.string().trim().min(2).max(1000),
  countryId: z.string().min(2).max(80).nullable(),
  gradeId: z.string().min(2).max(80).nullable(),
  semesterId: z.string().min(2).max(80).nullable(),
});

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).single();
    if (!profile || profile.status !== "active" || !["editor", "admin", "super_admin"].includes(profile.role)) {
      return NextResponse.json({ error: "ليست لديك صلاحية اختبار البحث." }, { status: 403 });
    }
    await enforceRateLimit(user.id, "search-test", 20, "1 m");
    const input = inputSchema.parse(await request.json());
    const embedding = await generateEmbedding(input.query, "RETRIEVAL_QUERY");
    const { data, error } = await supabase.rpc("match_curriculum_embeddings", {
      query_text: input.query,
      country_id: input.countryId,
      grade_id: input.gradeId,
      semester_id: input.semesterId,
      match_count: 10,
      query_embedding: `[${embedding.join(",")}]`,
    });
    if (error) return NextResponse.json({ error: `تعذر تنفيذ بحث قاعدة البيانات: ${error.message}` }, { status: 400 });
    return NextResponse.json({ hits: data ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تنفيذ البحث الدلالي.";
    const status = message.includes("Upstash") || message.includes("GEMINI_API_KEY") ? 503
      : message.includes("تجاوز حد") ? 429
      : error instanceof z.ZodError ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
