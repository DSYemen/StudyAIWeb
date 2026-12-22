import { NextResponse } from "next/server";
import { Buffer } from "node:buffer";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { generateEmbeddingsWithIsolation } from "@/lib/ai/embeddings";
import { classifyAiError, recordAiUsage, resolveGeminiApiKey } from "@/lib/ai/key-vault";
import { chunkPages, parseMarkdownFrontmatter } from "@/lib/curriculum/chunker";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 300;

async function extractDocument(
  bytes: Uint8Array,
  path: string,
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  actorId: string,
) {
  if (path.toLowerCase().endsWith(".md") || path.toLowerCase().endsWith(".markdown")) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = parseMarkdownFrontmatter(text);
    if (!parsed.body.trim()) throw new Error("ملف Markdown فارغ ولا يحتوي على محتوى دراسي.");
    return [{
      pageNumber: null,
      text: parsed.body,
      frontmatter: parsed.frontmatter,
    }];
  }
  if (path.toLowerCase().endsWith(".docx")) {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    if (result.messages.some((item) => item.type === "error")) throw new Error("تعذر استخراج نص DOCX بشكل كامل.");
    return [{ pageNumber: null, text: result.value }];
  }
  const extractedPages: string[] = [];
  await pdfParse(Buffer.from(bytes), {
    pagerender: async (pageData: {
      getTextContent: (options: { normalizeWhitespace: boolean; disableCombineTextItems: boolean }) =>
        Promise<{ items: Array<{ str: string }> }>;
    }) => {
      const text = await pageData.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false });
      const pageText = text.items.map((item) => item.str).join(" ");
      extractedPages.push(pageText);
      return pageText;
    },
  });
  if (extractedPages.some((text) => !text.trim())) {
    const apiKey = await resolveGeminiApiKey(supabase);
    if (bytes.byteLength > 20 * 1024 * 1024) {
      throw new Error("يتجاوز ملف PDF المصور حد OCR المباشر (20MB). قلل حجم الملف أو استخدم OCR مسبقاً.");
    }
    const ai = new GoogleGenAI({ apiKey });
    const ocrStartedAt = Date.now();
    let response;
    try {
      response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          parts: [
            { text: `استخرج النص العربي وكل المعادلات من هذا الكتاب بدقة. لا تضف معلومات غير موجودة. حافظ على المعادلات بصيغة LaTeX. أخرج كل صفحة بالتنسيق الحرفي <<<PAGE:رقم الصفحة>>> ثم نص الصفحة، وابدأ الصفحة الأولى بالرقم 1. يجب تضمين كل الصفحات حتى الخالية، واكتب <<<PAGE:رقم>>> على سطر مستقل.` },
            { inlineData: { mimeType: "application/pdf", data: Buffer.from(bytes).toString("base64") } },
          ],
        }],
      });
    } catch (error) {
      await recordAiUsage(supabase, {
        actorId,
        operation: "ocr",
        inputCount: 1,
        inputCharacters: bytes.byteLength,
        succeeded: false,
        errorCode: classifyAiError(error),
        durationMs: Date.now() - ocrStartedAt,
      });
      throw error;
    }
    await recordAiUsage(supabase, {
      actorId,
      operation: "ocr",
      inputCount: 1,
      inputCharacters: bytes.byteLength,
      succeeded: true,
      durationMs: Date.now() - ocrStartedAt,
    });
    const ocrText = response.text ?? "";
    const ocrPages = Array.from(ocrText.matchAll(/<<<PAGE:(\d+)>>>\s*([\s\S]*?)(?=<<<PAGE:\d+>>>|$)/g))
      .map((match) => ({ pageNumber: Number(match[1]), text: match[2].trim() }));
    if (!ocrPages.length) throw new Error("تعذر تقسيم نتيجة OCR إلى صفحات؛ أوقفنا المعالجة لتجنب فقدان مصادر الصفحات.");
    return ocrPages.map((page) => {
      const nativeText = extractedPages[page.pageNumber - 1]?.trim();
      return { ...page, text: nativeText || page.text };
    });
  }
  return extractedPages.map((text, index) => ({ pageNumber: index + 1, text }));
}

export async function POST(request: Request) {
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> | undefined;
  let claimedJobId: string | undefined;
  try {
    supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).single();
    if (!profile || profile.status !== "active" || !["editor", "admin", "super_admin"].includes(profile.role)) {
      return NextResponse.json({ error: "ليست لديك صلاحية معالجة المناهج." }, { status: 403 });
    }
    await enforceRateLimit(user.id, "book-process", 100, "1 h");
    const body = z.object({ jobId: z.string().uuid() }).parse(await request.json());
    const { data: job, error: jobLookupError } = await supabase.from("curriculum_ingestion_jobs")
      .select("id,book_id,semester_id,source_file_path,status,processed_chunks,started_at").eq("id", body.jobId).single();
    if (jobLookupError) throw new Error(`تعذر قراءة مهمة الاستيراد: ${jobLookupError.message}`);
    if (!job) return NextResponse.json({ error: "مهمة المعالجة غير موجودة." }, { status: 404 });
    const { data: claimed } = await supabase.from("curriculum_ingestion_jobs").update({
      status: "extracting", started_at: job.status === "queued" ? new Date().toISOString() : job.started_at,
      error_message: null,
    }).eq("id", job.id).in("status", ["queued", "failed", "extracting", "chunking", "embedding"]).select("id").maybeSingle();
    if (!claimed) return NextResponse.json({ error: "المهمة قيد التنفيذ بالفعل أو أُنجزت." }, { status: 409 });
    claimedJobId = job.id;

    const { data: file, error: storageError } = await supabase.storage.from("curriculum-pdfs").download(job.source_file_path);
    if (storageError || !file) throw new Error(`تعذر تنزيل الملف المصدر: ${storageError?.message ?? "الملف غير موجود."}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pages = await extractDocument(bytes, job.source_file_path, supabase, user.id);
    const chunks = chunkPages(pages);
    if (!chunks.length) throw new Error("لم يُعثر على نص قابل للاستخراج. قد يحتاج الملف المصور إلى OCR.");
    const { error: updateExtract } = await supabase.from("curriculum_ingestion_jobs")
      .update({ status: "chunking", total_chunks: chunks.length }).eq("id", job.id);
    if (updateExtract) throw new Error(`تعذر تحديث حالة المهمة: ${updateExtract.message}`);

    const { data: book, error: bookError } = await supabase.from("books")
      .select("id,name,grade_id,semester_id").eq("id", job.book_id).single();
    if (bookError || !book) throw new Error("تعذر قراءة سياق الكتاب.");
    const semesterId = job.semester_id ?? book.semester_id;
    if (semesterId) {
      const { data: semester, error: semesterError } = await supabase.from("semesters")
        .select("id,grade_id").eq("id", semesterId).maybeSingle();
      if (semesterError || !semester || (semester.grade_id !== null && semester.grade_id !== book.grade_id)) {
        throw new Error("الفصل الدراسي المحدد غير موجود أو غير متوافق مع صف الكتاب.");
      }
    }
    const { data: grade, error: gradeError } = await supabase.from("grades")
      .select("country_id").eq("id", book.grade_id).single();
    if (gradeError || !grade?.country_id) throw new Error("لم يتم العثور على دولة مرتبطة بصف الكتاب.");
    const countryId = grade.country_id;

    const { error: updateEmbedding } = await supabase.from("curriculum_ingestion_jobs")
      .update({ status: "embedding" }).eq("id", job.id);
    if (updateEmbedding) throw new Error(`تعذر تحديث حالة المهمة: ${updateEmbedding.message}`);

    const rootNodeId = `ing_${job.id.replace(/-/g, "")}_root`;
    const { error: rootError } = await supabase.from("nodes").upsert({
      id: rootNodeId, book_id: book.id, country_id: countryId, grade_id: book.grade_id,
      semester_id: semesterId, type: "book", title: book.name, content: null,
      page_number: null, order_index: 0, parent_id: null,
      path: `/${book.id}/ingest/${job.id}`, version: 1, token_count: 0,
      metadata: { ingestion_job_id: job.id, source_file_path: job.source_file_path, ingestion_root: true },
      embedding: null, is_published: false,
    }, { onConflict: "id" });
    if (rootError) throw new Error(`تعذر إنشاء جذر شجرة الكتاب: ${rootError.message}`);

    let completed = Math.min(job.status === "queued" ? 0 : (job.processed_chunks ?? 0), chunks.length);
    const batchLimit = 40;
    const startOffset = completed;
    for (let offset = startOffset; offset < Math.min(chunks.length, startOffset + batchLimit); offset += 20) {
      const batch = chunks.slice(offset, Math.min(offset + 20, chunks.length));
      const inputTexts = batch.map((chunk) => `${chunk.title}\n\n${chunk.content}`);
      const embedStartedAt = Date.now();
      let embeddingResult;
      try {
        embeddingResult = await generateEmbeddingsWithIsolation(inputTexts, "RETRIEVAL_DOCUMENT", supabase);
      } catch (error) {
        await recordAiUsage(supabase, {
          actorId: user.id,
          operation: "embedding",
          inputCount: inputTexts.length,
          inputCharacters: inputTexts.reduce((total, text) => total + text.length, 0),
          succeeded: false,
          errorCode: classifyAiError(error),
          durationMs: Date.now() - embedStartedAt,
        });
        throw error;
      }
      const embeddings = embeddingResult.embeddings;
      await recordAiUsage(supabase, {
        actorId: user.id,
        operation: "embedding",
        inputCount: inputTexts.length,
        inputCharacters: inputTexts.reduce((total, text) => total + text.length, 0),
        succeeded: embeddingResult.failedIndexes.length === 0,
        errorCode: embeddingResult.failedIndexes.length
          ? `isolated_chunks:${embeddingResult.failedIndexes.length}`
          : null,
        durationMs: Date.now() - embedStartedAt,
      });
      const rows = batch.map((chunk, index) => {
        const absoluteIndex = offset + index;
        return {
          id: `ing_${job.id.replace(/-/g, "")}_${absoluteIndex + 1}`,
          book_id: book.id, country_id: countryId, grade_id: book.grade_id,
          semester_id: semesterId, type: "section", title: chunk.title,
          content: chunk.content, page_number: chunk.pageNumber, order_index: absoluteIndex,
          parent_id: rootNodeId, path: `/${book.id}/ingest/${job.id}/c${absoluteIndex + 1}`,
          version: 1, token_count: chunk.content.split(/\s+/).length,
          embedding: embeddings[index], is_published: false,
          metadata: {
            ingestion_job_id: job.id,
            source_file_path: job.source_file_path,
            source_format: job.source_file_path.toLowerCase().endsWith(".md") || job.source_file_path.toLowerCase().endsWith(".markdown") ? "markdown" : job.source_file_path.toLowerCase().endsWith(".docx") ? "docx" : "pdf",
            chunk_index: absoluteIndex,
            heading_level: chunk.headingLevel,
            embedding_error: embeddingResult.failedIndexes.includes(index)
              ? "فشل إنشاء تضمين هذا المقطع؛ حُفظ النص كمسودة للمراجعة."
              : null,
          },
        };
      });
      const { error: insertError } = await supabase.from("nodes").upsert(rows, { onConflict: "id" });
      if (insertError) throw new Error(`تعذر حفظ دفعة المقاطع: ${insertError.message}`);
      completed += rows.length;
      const { error: progressError } = await supabase.from("curriculum_ingestion_jobs")
        .update({ processed_chunks: completed }).eq("id", job.id);
      if (progressError) throw new Error(`تعذر حفظ تقدم المعالجة: ${progressError.message}`);
    }

    if (completed < chunks.length) {
      await supabase.from("curriculum_ingestion_jobs").update({
        status: "embedding", processed_chunks: completed, total_chunks: chunks.length,
      }).eq("id", job.id);
      return NextResponse.json({
        totalChunks: chunks.length,
        processedChunks: completed,
        continueProcessing: true,
      });
    }

    const { count: failedChunkCount, error: savedChunksError } = await supabase.from("nodes")
      .select("id", { count: "exact", head: true })
      .contains("metadata", { ingestion_job_id: job.id, embedding_error: "فشل إنشاء تضمين هذا المقطع؛ حُفظ النص كمسودة للمراجعة." });
    if (savedChunksError) throw new Error(`تعذر التحقق من المقاطع المعزولة: ${savedChunksError.message}`);
    const failedCount = failedChunkCount ?? 0;
    const { error: completeError } = await supabase.from("curriculum_ingestion_jobs").update({
      status: "completed", completed_at: new Date().toISOString(), total_chunks: chunks.length,
      processed_chunks: completed,
      error_message: failedCount
        ? `اكتملت المعالجة مع ${failedCount} مقطعاً محفوظاً كمسودة دون تضمين. راجع هذه المقاطع وأعد تضمينها بعد معالجة المشكلة.`
        : null,
    }).eq("id", job.id);
    if (completeError) throw new Error(`تعذر تسجيل اكتمال المهمة: ${completeError.message}`);
    return NextResponse.json({
      totalChunks: completed,
      processedChunks: completed,
      continueProcessing: false,
      failedChunks: failedCount,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "حدث خطأ أثناء معالجة الكتاب.";
    if (supabase && claimedJobId) {
      const { error: updateError } = await supabase.from("curriculum_ingestion_jobs").update({
        status: "failed", error_message: message.slice(0, 2000),
      }).eq("id", claimedJobId);
      if (updateError) console.error("Failed to persist ingestion error", updateError);
    }
    const status = error instanceof z.ZodError ? 400
      : message.includes("Upstash") || message.includes("GEMINI_API_KEY") || message.includes("APP_SETTINGS_ENCRYPTION_KEY")
        || message.includes("لم يتم إعداد مفتاح Gemini") ? 503
      : message.includes("تجاوز حد") ? 429 : message.includes("UUID") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
