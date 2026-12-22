import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const questionSchema = z.object({
  id: z.string().trim().min(2).max(80).optional().default(""),
  section_id: z.string().trim().min(2).max(80),
  subject_id: z.string().trim().min(2).max(80),
  country_id: z.string().trim().min(2).max(80),
  grade_id: z.string().trim().min(2).max(80),
  semester_id: z.string().trim().optional().default(""),
  question_text: z.string().trim().min(3).max(10000),
  option_a: z.string().trim().min(1).max(2000),
  option_b: z.string().trim().min(1).max(2000),
  option_c: z.string().trim().min(1).max(2000),
  option_d: z.string().trim().min(1).max(2000),
  correct_answer: z.coerce.number().int().min(0).max(3),
  explanation: z.string().trim().max(10000).optional().default(""),
  year: z.string().trim().max(12).optional().default("2024"),
  is_ministerial: z.union([z.boolean(), z.string()]).optional().default(true).transform((value) => value === true || value === "true"),
  difficulty: z.enum(["easy", "medium", "hard"]).optional().default("medium"),
});

function generateQuestionId(index: number, questionText: string) {
  const slug = questionText.normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 48);
  return `question_${slug || crypto.randomUUID().slice(0, 8)}_${index + 1}`;
}

function parseCsv(input: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }

  if (quoted) throw new Error("ملف CSV يحتوي على علامة اقتباس غير مكتملة.");
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const headers = rows.shift()?.map((header) => header.trim().replace(/^\uFEFF/, "")) ?? [];
  if (!headers.length || headers.some((header) => !header)) throw new Error("يجب أن يحتوي CSV على صف عناوين واضح.");
  return rows.filter((values) => values.some((value) => value.trim())).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
    const { data: actor } = await supabase.from("profiles").select("role,status").eq("id", user.id).single();
    if (!actor || actor.status !== "active" || !["editor", "admin", "super_admin"].includes(actor.role)) {
      return NextResponse.json({ error: "ليست لديك صلاحية استيراد الأسئلة." }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "اختر ملف JSON أو CSV." }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "الحد الأقصى لحجم الملف هو 5MB." }, { status: 413 });
    const extension = file.name.toLowerCase().split(".").pop();
    if (!["json", "csv"].includes(extension ?? "")) return NextResponse.json({ error: "امتداد الملف يجب أن يكون JSON أو CSV." }, { status: 415 });
    const text = await file.text();
    const rows: unknown = extension === "json" ? JSON.parse(text) : parseCsv(text);
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) {
      return NextResponse.json({ error: "يجب أن يحتوي الملف على ما بين سؤال واحد و500 سؤال." }, { status: 400 });
    }
    const parsed = z.array(questionSchema).safeParse(rows);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json({ error: `السطر ${Number(firstIssue?.path[0] ?? 0) + 1}: ${firstIssue?.message ?? "بيانات غير صالحة."}` }, { status: 400 });
    }
    const payload = parsed.data.map((item, index) => ({
      ...item,
      id: item.id || generateQuestionId(index, item.question_text),
      semester_id: item.semester_id || null,
      is_published: false,
    }));
    const { error } = await supabase.from("question_bank_items").insert(payload);
    if (error) return NextResponse.json({ error: error.code === "23505" ? "يوجد معرّف سؤال مكرر." : error.message }, { status: 400 });
    return NextResponse.json({ inserted: payload.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر قراءة ملف الأسئلة." }, { status: 400 });
  }
}
