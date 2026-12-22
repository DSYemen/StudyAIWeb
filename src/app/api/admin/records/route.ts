import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateEmbedding } from "@/lib/ai/embeddings";
import { classifyAiError, recordAiUsage } from "@/lib/ai/key-vault";

const shortId = z.string().trim().min(2).max(80).regex(/^[\p{L}\p{N}_-]+$/u, "المعرّف يجب أن يتكون من حروف أو أرقام أو شرطة.");
const optionalShortId = z.union([shortId, z.literal("")]).optional();
function generateId(prefix: string, name?: string) {
  const slug = (name ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return `${prefix}_${slug || crypto.randomUUID().slice(0, 8)}`;
}
const title = z.string().trim().min(2).max(180);
const countrySchema = z.object({
  id: optionalShortId, name: title, code: z.string().trim().length(2).toUpperCase(),
  flag_emoji: z.string().trim().max(8).default("🏳️"), sort_order: z.number().int().min(0).default(0),
});
const gradeSchema = z.object({
  id: optionalShortId, country_id: shortId, name: title, track: z.enum(["general", "scientific", "literary"]).default("general"),
  sort_order: z.number().int().min(0).default(0),
});
const semesterSchema = z.object({
  id: optionalShortId,
  name: title, term_number: z.number().int().min(0).max(3).default(0),
  sort_order: z.number().int().min(0).default(0),
});
const bookSchema = z.object({
  id: optionalShortId, grade_id: shortId, semester_id: shortId.optional().or(z.literal("")),
  name: title, subject_code: z.string().trim().max(20).optional().or(z.literal("")),
  academic_year: z.string().trim().max(20).default("2025-2026"),
});
const unitSchema = z.object({
  id: optionalShortId, book_id: shortId, semester_id: shortId.optional().or(z.literal("")),
  title, description: z.string().trim().max(2000).default(""), order_index: z.number().int().min(0).default(0),
});
const lessonSchema = z.object({
  id: optionalShortId, unit_id: shortId, title, content: z.string().trim().min(1).max(50000),
  summary: z.string().trim().max(4000).default(""), page_number: z.number().int().min(1).default(1),
  order_index: z.number().int().min(0).default(0),
});
const nodeSchema = z.object({
  id: optionalShortId, book_id: shortId, country_id: shortId.optional().or(z.literal("")),
  grade_id: shortId.optional().or(z.literal("")), semester_id: shortId.optional().or(z.literal("")),
  type: z.enum(["book", "unit", "lesson", "section", "concept", "formula", "summary", "exercise"]),
  title, content: z.string().trim().max(50000).default(""), page_number: z.number().int().min(1),
  parent_id: shortId.optional().or(z.literal("")), path: z.string().trim().min(1).max(500),
  order_index: z.number().int().min(0).default(0),
});
const questionSchema = z.object({
  id: optionalShortId, section_id: shortId, subject_id: shortId, country_id: shortId,
  grade_id: shortId, semester_id: shortId.optional().or(z.literal("")),
  question_text: z.string().trim().min(3).max(10000),
  option_a: title, option_b: title, option_c: title, option_d: title,
  correct_answer: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(10000).default(""), year: z.string().trim().max(12).default("2024"),
  is_ministerial: z.boolean().default(true), difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  is_published: z.boolean().default(false),
});
const questionSubjectSchema = z.object({
  id: optionalShortId,
  name: title,
  emoji: z.string().trim().max(8).default("📘"),
  color_hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#3B82F6"),
  sort_order: z.number().int().min(0).default(0),
});
const questionSectionSchema = z.object({
  id: optionalShortId,
  subject_id: shortId,
  grade_id: shortId.optional().or(z.literal("")),
  semester_id: shortId.optional().or(z.literal("")),
  title,
  description: z.string().trim().max(2000).default(""),
});
const countryEditSchema = countrySchema.extend({ id: shortId, is_active: z.boolean() });
const gradeEditSchema = gradeSchema.extend({ id: shortId, is_active: z.boolean() });
const semesterEditSchema = semesterSchema.extend({ id: shortId, is_active: z.boolean() });
const bookEditSchema = bookSchema.extend({ id: shortId });
const unitEditSchema = unitSchema.extend({ id: shortId, is_active: z.boolean() });
const lessonEditSchema = lessonSchema.extend({ id: shortId, is_active: z.boolean() });
const nodeEditSchema = nodeSchema.extend({ id: shortId });
const questionEditSchema = questionSchema.extend({ id: shortId });
const questionSubjectEditSchema = questionSubjectSchema.extend({ id: shortId, is_active: z.boolean() });
const questionSectionEditSchema = questionSectionSchema.extend({ id: shortId, is_active: z.boolean() });
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createCountry"), data: countrySchema }),
  z.object({ action: z.literal("createGrade"), data: gradeSchema }),
  z.object({ action: z.literal("createSemester"), data: semesterSchema }),
  z.object({ action: z.literal("createBook"), data: bookSchema }),
  z.object({ action: z.literal("createUnit"), data: unitSchema }),
  z.object({ action: z.literal("createLesson"), data: lessonSchema }),
  z.object({ action: z.literal("createNode"), data: nodeSchema }),
  z.object({ action: z.literal("createQuestion"), data: questionSchema }),
  z.object({ action: z.literal("createQuestionSubject"), data: questionSubjectSchema }),
  z.object({ action: z.literal("createQuestionSection"), data: questionSectionSchema }),
  z.object({ action: z.literal("updateCountry"), data: countryEditSchema }),
  z.object({ action: z.literal("updateGrade"), data: gradeEditSchema }),
  z.object({ action: z.literal("updateSemester"), data: semesterEditSchema }),
  z.object({ action: z.literal("updateBook"), data: bookEditSchema }),
  z.object({ action: z.literal("updateUnit"), data: unitEditSchema }),
  z.object({ action: z.literal("updateLesson"), data: lessonEditSchema }),
  z.object({ action: z.literal("updateNode"), data: nodeEditSchema }),
  z.object({ action: z.literal("updateQuestion"), data: questionEditSchema }),
  z.object({ action: z.literal("updateQuestionSubject"), data: questionSubjectEditSchema }),
  z.object({ action: z.literal("updateQuestionSection"), data: questionSectionEditSchema }),
  z.object({ action: z.literal("toggleCountryActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleGradeActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleSemesterActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleUnitActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleLessonActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleQuestionSubjectActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("toggleQuestionSectionActive"), data: z.object({ id: shortId, is_active: z.boolean() }) }),
  z.object({ action: z.literal("deleteCountry"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteGrade"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteSemester"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteBook"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteUnit"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteLesson"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteQuestionSubject"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("deleteQuestionSection"), data: z.object({ id: shortId }) }),
  z.object({ action: z.literal("toggleBookPublication"), data: z.object({ book_id: shortId, is_published: z.boolean() }) }),
  z.object({ action: z.literal("toggleBooksPublication"), data: z.object({ book_ids: z.array(shortId).min(1).max(500), is_published: z.boolean() }) }),
  z.object({ action: z.literal("toggleNodePublication"), data: z.object({ node_id: shortId, is_published: z.boolean() }) }),
  z.object({ action: z.literal("toggleNodesPublication"), data: z.object({ node_ids: z.array(shortId).min(1).max(500), is_published: z.boolean() }) }),
  z.object({ action: z.literal("deleteNodes"), data: z.object({ node_ids: z.array(shortId).min(1).max(500) }) }),
  z.object({ action: z.literal("toggleQuestionPublication"), data: z.object({ question_id: shortId, is_published: z.boolean() }) }),
  z.object({ action: z.literal("toggleQuestionsPublication"), data: z.object({ question_ids: z.array(shortId).min(1).max(500), is_published: z.boolean() }) }),
  z.object({ action: z.literal("deleteQuestions"), data: z.object({ question_ids: z.array(shortId).min(1).max(500) }) }),
  z.object({ action: z.literal("updateUserAccess"), data: z.object({
    user_id: z.string().uuid(), role: z.enum(["student", "teacher", "editor", "admin", "super_admin"]),
    status: z.enum(["active", "suspended", "deleted"]),
  }) }),
  z.object({ action: z.literal("updatePlan"), data: z.object({
    id: shortId, price_cents: z.number().int().min(0).max(10000000),
    monthly_ai_message_limit: z.number().int().min(-1).max(10000000),
    offline_books_limit: z.number().int().min(-1).max(100000),
    is_active: z.boolean(), is_popular: z.boolean(),
  }) }),
]);

export async function POST(request: Request) {
  try {
    const body = actions.parse(await request.json());
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
    const { data: actor, error: profileError } = await supabase.from("profiles")
      .select("role,status").eq("id", user.id).single();
    if (profileError || !actor || actor.status !== "active" || !["editor", "admin", "super_admin"].includes(actor.role)) {
      return NextResponse.json({ error: "ليست لديك صلاحية تنفيذ هذه العملية." }, { status: 403 });
    }

    let result;
    switch (body.action) {
      case "updateCountry":
        result = await supabase.from("countries").update(body.data).eq("id", body.data.id);
        break;
      case "updateGrade":
        result = await supabase.from("grades").update(body.data).eq("id", body.data.id);
        break;
      case "updateSemester": {
        const { id, ...semester } = body.data;
        result = await supabase.from("semesters").update({ ...semester, grade_id: null }).eq("id", id);
        break;
      }
      case "updateBook": {
        const { id, semester_id, subject_code, ...book } = body.data;
        result = await supabase.from("books").update({
          ...book, semester_id: semester_id || null, subject_code: subject_code || null,
        }).eq("id", id);
        break;
      }
      case "updateUnit": {
        const { id, semester_id, ...unit } = body.data;
        result = await supabase.from("units").update({
          ...unit, semester_id: semester_id || null,
        }).eq("id", id);
        break;
      }
      case "updateLesson": {
        const { id, ...lesson } = body.data;
        result = await supabase.from("lessons").update(lesson).eq("id", id);
        break;
      }
      case "updateNode": {
        const { id, country_id, grade_id, semester_id, parent_id, ...node } = body.data;
        const { data: existingNode, error: existingNodeError } = await supabase.from("nodes")
          .select("type,title,content").eq("id", id).maybeSingle();
        if (existingNodeError || !existingNode) {
          return NextResponse.json({ error: "تعذر العثور على العقدة المراد تعديلها." }, { status: 404 });
        }
        const textChanged = existingNode.type !== "book"
          && (existingNode.title !== node.title || existingNode.content !== node.content);
        let embedding: number[] | null | undefined;
        if (textChanged && node.content) {
          const startedAt = Date.now();
          try {
            embedding = await generateEmbedding(`${node.title}\n\n${node.content}`, "RETRIEVAL_DOCUMENT", supabase);
            await recordAiUsage(supabase, {
              actorId: user.id,
              operation: "embedding",
              inputCount: 1,
              inputCharacters: `${node.title}\n\n${node.content}`.length,
              succeeded: true,
              durationMs: Date.now() - startedAt,
            });
          } catch (error) {
            await recordAiUsage(supabase, {
              actorId: user.id,
              operation: "embedding",
              inputCount: 1,
              inputCharacters: `${node.title}\n\n${node.content}`.length,
              succeeded: false,
              errorCode: classifyAiError(error),
              durationMs: Date.now() - startedAt,
            });
            return NextResponse.json({
              error: "لم يتم حفظ التعديل لأن إعادة إنشاء تضمين العقدة فشلت. تحقق من مفتاح Gemini وحاول مجدداً.",
            }, { status: 503 });
          }
        } else if (textChanged) {
          embedding = null;
        }
        result = await supabase.from("nodes").update({
          ...node,
          country_id: country_id || null,
          grade_id: grade_id || null,
          semester_id: semester_id || null,
          parent_id: parent_id || null,
          ...(textChanged ? { embedding } : {}),
        }).eq("id", id);
        break;
      }
      case "updateQuestion": {
        const { id, semester_id, ...question } = body.data;
        result = await supabase.from("question_bank_items").update({
          ...question, semester_id: semester_id || null,
        }).eq("id", id);
        break;
      }
      case "updateQuestionSubject": {
        const { id, ...subject } = body.data;
        result = await supabase.from("question_bank_subjects").update(subject).eq("id", id);
        break;
      }
      case "updateQuestionSection": {
        const { id, grade_id, semester_id, ...section } = body.data;
        result = await supabase.from("question_bank_sections").update({
          ...section, grade_id: grade_id || null, semester_id: semester_id || null,
        }).eq("id", id);
        break;
      }
      case "toggleCountryActive":
        result = await supabase.from("countries").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleGradeActive":
        result = await supabase.from("grades").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleSemesterActive":
        if (["academic_year_full", "semester_1", "semester_2"].includes(body.data.id) && !body.data.is_active) {
          return NextResponse.json({ error: "لا يمكن تعطيل الفصول الأساسية المستخدمة على مستوى المنصة." }, { status: 400 });
        }
        result = await supabase.from("semesters").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleUnitActive":
        result = await supabase.from("units").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleLessonActive":
        result = await supabase.from("lessons").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleQuestionSubjectActive":
        result = await supabase.from("question_bank_subjects").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "toggleQuestionSectionActive":
        result = await supabase.from("question_bank_sections").update({ is_active: body.data.is_active }).eq("id", body.data.id);
        break;
      case "deleteCountry":
        result = await supabase.from("countries").delete().eq("id", body.data.id);
        break;
      case "deleteGrade":
        result = await supabase.from("grades").delete().eq("id", body.data.id);
        break;
      case "deleteSemester":
        if (["academic_year_full", "semester_1", "semester_2"].includes(body.data.id)) {
          return NextResponse.json({ error: "لا يمكن حذف أحد الفصول الأساسية." }, { status: 400 });
        }
        result = await supabase.from("semesters").delete().eq("id", body.data.id);
        break;
      case "deleteBook":
        result = await supabase.from("books").delete().eq("id", body.data.id);
        break;
      case "deleteUnit":
        result = await supabase.from("units").delete().eq("id", body.data.id);
        break;
      case "deleteLesson":
        result = await supabase.from("lessons").delete().eq("id", body.data.id);
        break;
      case "deleteQuestionSubject":
        result = await supabase.from("question_bank_subjects").delete().eq("id", body.data.id);
        break;
      case "deleteQuestionSection":
        result = await supabase.from("question_bank_sections").delete().eq("id", body.data.id);
        break;
      case "createCountry":
        result = await supabase.from("countries").insert({
          ...body.data,
          id: body.data.id || generateId("country", body.data.name),
        });
        break;
      case "createGrade":
        result = await supabase.from("grades").insert({
          ...body.data,
          id: body.data.id || generateId("grade", body.data.name),
        });
        break;
      case "createSemester":
        result = await supabase.from("semesters").insert({
          ...body.data,
          id: body.data.id || generateId("semester", body.data.name),
          grade_id: null,
        });
        break;
      case "createBook": {
        const { semester_id, subject_code, ...book } = body.data;
        result = await supabase.from("books").insert({
          ...book,
          id: body.data.id || generateId("book", body.data.name),
          semester_id: semester_id || null, subject_code: subject_code || null,
          is_published: false, version: 1,
        });
        break;
      }
      case "createUnit":
        result = await supabase.from("units").insert({
          ...body.data,
          id: body.data.id || generateId("unit", body.data.title),
          semester_id: body.data.semester_id || null,
        });
        break;
      case "createLesson":
        result = await supabase.from("lessons").insert({
          ...body.data,
          id: body.data.id || generateId("lesson", body.data.title),
        });
        break;
      case "createNode":
        result = await supabase.from("nodes").insert({
          ...body.data,
          id: body.data.id || generateId("node", body.data.title),
          country_id: body.data.country_id || null,
          grade_id: body.data.grade_id || null,
          semester_id: body.data.semester_id || null,
          parent_id: body.data.parent_id || null,
          is_published: false,
        });
        break;
      case "createQuestion":
        result = await supabase.from("question_bank_items").insert({
          ...body.data,
          id: body.data.id || generateId("question", body.data.question_text),
          semester_id: body.data.semester_id || null,
        });
        break;
      case "createQuestionSubject":
        result = await supabase.from("question_bank_subjects").insert({
          ...body.data,
          id: body.data.id || generateId("subject", body.data.name),
        });
        break;
      case "createQuestionSection":
        result = await supabase.from("question_bank_sections").insert({
          ...body.data,
          id: body.data.id || generateId("section", body.data.title),
          grade_id: body.data.grade_id || null,
          semester_id: body.data.semester_id || null,
        });
        break;
      case "toggleBookPublication": {
        if (!["admin", "super_admin"].includes(actor.role)) {
          return NextResponse.json({ error: "نشر الكتب متاح للمشرفين فقط." }, { status: 403 });
        }
        const { data: book, error } = await supabase.from("books")
          .select("version,is_published").eq("id", body.data.book_id).single();
        if (error || !book) return NextResponse.json({ error: "لم يتم العثور على الكتاب." }, { status: 404 });
        if (book.is_published === body.data.is_published) return NextResponse.json({ ok: true });
        const { data: updatedBook, error: bookUpdateError } = await supabase.from("books").update({
          is_published: body.data.is_published, version: book.version + 1,
        }).eq("id", body.data.book_id).eq("version", book.version).select("id").maybeSingle();
        if (bookUpdateError) return NextResponse.json({ error: bookUpdateError.message }, { status: 400 });
        if (!updatedBook) return NextResponse.json({ error: "تغير الكتاب بالتزامن. أعد تحميل الصفحة وحاول مجدداً." }, { status: 409 });
        result = { error: null };
        break;
      }
      case "toggleBooksPublication": {
        if (!["admin", "super_admin"].includes(actor.role)) {
          return NextResponse.json({ error: "نشر الكتب متاح للمشرفين فقط." }, { status: 403 });
        }
        const uniqueIds = [...new Set(body.data.book_ids)];
        const { data: books, error: booksError } = await supabase.from("books")
          .select("id,version,is_published").in("id", uniqueIds);
        if (booksError) return NextResponse.json({ error: booksError.message }, { status: 400 });
        if (!books || books.length !== uniqueIds.length) {
          return NextResponse.json({ error: "تضمن الاختيار كتاباً غير موجود. أعد تحميل الصفحة." }, { status: 404 });
        }
        for (const book of books) {
          if (book.is_published === body.data.is_published) continue;
          const { data: updatedBook, error: updateError } = await supabase.from("books").update({
            is_published: body.data.is_published, version: book.version + 1,
          }).eq("id", book.id).eq("version", book.version).select("id").maybeSingle();
          if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });
          if (!updatedBook) return NextResponse.json({ error: "تغيرت بيانات أحد الكتب بالتزامن. أعد تحميل الصفحة وحاول مجدداً." }, { status: 409 });
        }
        result = { error: null };
        break;
      }
      case "toggleNodePublication": {
        const { data: node, error: nodeError } = await supabase.from("nodes")
          .select("book_id,is_published").eq("id", body.data.node_id).single();
        if (nodeError || !node) return NextResponse.json({ error: "لم يتم العثور على المقطع." }, { status: 404 });
        if (node.is_published === body.data.is_published) return NextResponse.json({ ok: true });
        const { data: book, error: bookError } = await supabase.from("books")
          .select("version").eq("id", node.book_id).single();
        if (bookError || !book) return NextResponse.json({ error: "تعذر الوصول إلى إصدار الكتاب." }, { status: 400 });
        const { data: updatedBook, error: versionError } = await supabase.from("books")
          .update({ version: book.version + 1 }).eq("id", node.book_id).eq("version", book.version).select("id").maybeSingle();
        if (versionError) return NextResponse.json({ error: `تعذر تحديث إصدار الكتاب: ${versionError.message}` }, { status: 400 });
        if (!updatedBook) return NextResponse.json({ error: "تغير إصدار الكتاب بالتزامن. أعد تحميل الصفحة وحاول مجدداً." }, { status: 409 });
        result = await supabase.from("nodes").update({ is_published: body.data.is_published }).eq("id", body.data.node_id);
        if (result.error) return NextResponse.json({ error: `تعذر تحديث المقطع بعد رفع إصدار الكتاب: ${result.error.message}` }, { status: 500 });
        break;
      }
      case "toggleNodesPublication": {
        const uniqueIds = [...new Set(body.data.node_ids)];
        const { data: nodes, error: nodesError } = await supabase.from("nodes")
          .select("id,book_id").in("id", uniqueIds);
        if (nodesError) return NextResponse.json({ error: nodesError.message }, { status: 400 });
        if (!nodes?.length) return NextResponse.json({ error: "لم يتم العثور على العقد المحددة." }, { status: 404 });
        const bookIds = [...new Set(nodes.map((node) => node.book_id))];
        for (const bookId of bookIds) {
          const { data: book } = await supabase.from("books").select("version").eq("id", bookId).single();
          if (book) await supabase.from("books").update({ version: book.version + 1 }).eq("id", bookId).eq("version", book.version);
        }
        result = await supabase.from("nodes").update({ is_published: body.data.is_published }).in("id", uniqueIds);
        break;
      }
      case "deleteNodes": {
        const uniqueIds = [...new Set(body.data.node_ids)];
        result = await supabase.from("nodes").delete().in("id", uniqueIds);
        break;
      }
      case "toggleQuestionPublication":
        result = await supabase.from("question_bank_items")
          .update({ is_published: body.data.is_published }).eq("id", body.data.question_id);
        break;
      case "toggleQuestionsPublication":
        result = await supabase.from("question_bank_items")
          .update({ is_published: body.data.is_published }).in("id", [...new Set(body.data.question_ids)]);
        break;
      case "deleteQuestions":
        result = await supabase.from("question_bank_items")
          .delete().in("id", [...new Set(body.data.question_ids)]);
        break;
      case "updateUserAccess": {
        if (!["admin", "super_admin"].includes(actor.role)) {
          return NextResponse.json({ error: "إدارة صلاحيات المستخدمين متاحة للمشرفين فقط." }, { status: 403 });
        }
        if (body.data.user_id === user.id) {
          return NextResponse.json({ error: "لا يمكنك تغيير دورك أو حالة حسابك من هذه الشاشة." }, { status: 400 });
        }
        const { data: target, error: targetError } = await supabase.from("profiles")
          .select("role").eq("id", body.data.user_id).single();
        if (targetError || !target) return NextResponse.json({ error: "المستخدم المحدد غير موجود." }, { status: 404 });
        if (actor.role !== "super_admin" && body.data.role !== target.role
          && ["admin", "super_admin"].includes(body.data.role)) {
          return NextResponse.json({ error: "منح دور المشرف أو المشرف الأعلى يتطلب صلاحية المشرف الأعلى." }, { status: 403 });
        }
        result = await supabase.from("profiles").update({
          role: body.data.role, status: body.data.status,
        }).eq("id", body.data.user_id);
        break;
      }
      case "updatePlan":
        if (!["admin", "super_admin"].includes(actor.role)) {
          return NextResponse.json({ error: "إدارة الباقات متاحة للمشرفين فقط." }, { status: 403 });
        }
        result = await supabase.from("subscription_plans").update(body.data).eq("id", body.data.id);
        break;
    }
    if (result.error) {
      const duplicate = result.error.code === "23505";
      return NextResponse.json({ error: duplicate ? "المعرّف مستخدم بالفعل." : result.error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "البيانات المدخلة غير صالحة." }, { status: 400 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تنفيذ الطلب." }, { status: 400 });
  }
}
