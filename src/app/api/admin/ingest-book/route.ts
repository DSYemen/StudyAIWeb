import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MARKDOWN_TYPES = new Set(["text/markdown", "text/plain", "application/octet-stream"]);

function isValidUtf8(bytes: Uint8Array) {
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoder.decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).single();
    if (!profile || profile.status !== "active" || !["editor", "admin", "super_admin"].includes(profile.role)) {
      return NextResponse.json({ error: "ليست لديك صلاحية رفع المناهج." }, { status: 403 });
    }
    await enforceRateLimit(user.id, "book-upload", 50, "1 h");

    const form = await request.formData();
    const file = form.get("file");
    const bookId = form.get("bookId");
    const requestedSemesterId = form.get("semesterId");
    if (!(file instanceof File) || typeof bookId !== "string" || !/^[\p{L}\p{N}_-]{2,80}$/u.test(bookId)) {
      return NextResponse.json({ error: "بيانات الكتاب أو الملف غير صالحة." }, { status: 400 });
    }
    if (requestedSemesterId !== null
      && (typeof requestedSemesterId !== "string" || !/^[\p{L}\p{N}_-]{2,80}$/u.test(requestedSemesterId))) {
      return NextResponse.json({ error: "الفصل الدراسي المحدد غير صالح." }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "حجم الملف يجب أن يكون بين 1 بايت و50MB." }, { status: 413 });
    }
    const fileName = file.name.toLowerCase();
    const isPdf = fileName.endsWith(".pdf") && file.type === "application/pdf";
    const isDocx = fileName.endsWith(".docx") && file.type === DOCX_MIME;
    const isMarkdown = (fileName.endsWith(".md") || fileName.endsWith(".markdown"))
      && (!file.type || MARKDOWN_TYPES.has(file.type));
    if (!isPdf && !isDocx && !isMarkdown) {
      return NextResponse.json({ error: "يُقبل PDF أو DOCX أو Markdown فقط بنوع MIME مطابق." }, { status: 415 });
    }
    const buffer = new Uint8Array(await file.arrayBuffer());
    const signature = new TextDecoder().decode(buffer.slice(0, 4));
    if ((isPdf && !new TextDecoder().decode(buffer.slice(0, 5)).startsWith("%PDF-"))
      || (isDocx && signature !== "PK\u0003\u0004")
      || (isMarkdown && !isValidUtf8(buffer))) {
      return NextResponse.json({ error: "محتوى الملف لا يطابق نوع الملف المعلن." }, { status: 415 });
    }

    const { data: book, error: bookError } = await supabase.from("books")
      .select("id,grade_id,semester_id").eq("id", bookId).single();
    if (bookError || !book) return NextResponse.json({ error: "الكتاب المحدد غير موجود." }, { status: 404 });
    if (requestedSemesterId) {
      const { data: semester, error: semesterError } = await supabase.from("semesters")
        .select("id,grade_id").eq("id", requestedSemesterId).maybeSingle();
      if (semesterError || !semester || (semester.grade_id !== null && semester.grade_id !== book.grade_id)) {
        return NextResponse.json({ error: "الفصل لا يتبع الصف الدراسي المرتبط بالكتاب." }, { status: 400 });
      }
    }
    const { data: grade, error: gradeError } = await supabase.from("grades").select("country_id").eq("id", book.grade_id).single();
    if (gradeError || !grade) return NextResponse.json({ error: "تعذر تحديد الدولة والصف للكتاب." }, { status: 400 });

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
    const path = `${grade.country_id}/${book.grade_id}/${book.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: storageError } = await supabase.storage.from("curriculum-pdfs").upload(path, buffer, {
      contentType: isPdf ? "application/pdf" : isDocx ? DOCX_MIME : "text/markdown", upsert: false,
    });
    if (storageError) return NextResponse.json({ error: `تعذر حفظ الملف في Storage: ${storageError.message}` }, { status: 400 });

    const { data: job, error: jobError } = await supabase.from("curriculum_ingestion_jobs").insert({
      book_id: book.id, semester_id: requestedSemesterId || book.semester_id,
      uploaded_by: user.id, source_file_path: path, status: "queued",
    }).select("id").single();
    if (jobError) {
      await supabase.storage.from("curriculum-pdfs").remove([path]);
      return NextResponse.json({ error: `تعذر تسجيل مهمة المعالجة: ${jobError.message}` }, { status: 400 });
    }
    return NextResponse.json({ jobId: job.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر رفع الملف.";
    const status = message.includes("Upstash") ? 503 : message.includes("تجاوز حد") ? 429 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
