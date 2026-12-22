import "server-only";

import { GoogleGenAI } from "@google/genai";

export async function generateEmbedding(text: string, taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const [embedding] = await generateEmbeddings([text], taskType);
  return embedding;
}

export async function generateEmbeddings(texts: string[], taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("يرجى ضبط GEMINI_API_KEY لتفعيل البحث والتضمينات.");
  if (!texts.length) return [];
  const ai = new GoogleGenAI({ apiKey });
  async function embedOne(text: string) {
    const result = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: text.slice(0, 8000),
      config: { taskType, outputDimensionality: 1536 },
    });
    const values = result.embeddings?.[0]?.values;
    if (!values) throw new Error("لم يعرض مزود التضمينات أي متجه.");
    if (values.length === 1536) {
      if (values.every((value) => Number.isFinite(value))) return values;
      throw new Error("تضمن مزود التضمينات قيماً رقمية غير صالحة.");
    }
    if (values.length > 1536) {
      const truncated = values.slice(0, 1536);
      if (truncated.every((value) => Number.isFinite(value))) return truncated;
      throw new Error("تضمن مزود التضمينات قيماً رقمية غير صالحة.");
    }
    throw new Error(`أعاد مزود التضمينات بُعداً غير متوافق: ${values.length} بدلاً من 1536.`);
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      if (texts.length === 1) return [await embedOne(texts[0])];
      const embeddings: number[][] = [];
      for (let index = 0; index < texts.length; index += 4) {
        const batch = texts.slice(index, index + 4);
        const batchEmbeddings = await Promise.all(batch.map((text) => embedOne(text)));
        embeddings.push(...batchEmbeddings);
      }
      return embeddings;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
      const retryable = /\b(429|503|500|502|504)\b|quota|rate|resource_exhausted|temporarily/i.test(message);
      if (!retryable || attempt === 6) break;
      const retryAfter = /retryDelay.*?(\d+)s/i.exec(message);
      const delay = retryAfter ? Number(retryAfter[1]) * 1000 : Math.min(30000, 750 * 2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  const message = lastError instanceof Error ? lastError.message : "تعذر الاتصال بمزود التضمينات.";
  throw new Error(/quota|rate|resource_exhausted|429/i.test(message)
    ? "تجاوزت حصة التضمينات المؤقتة. تمت جدولة المهمة وسيتم استئنافها تلقائياً عند توفر الحصة."
    : `تعذر توليد التضمينات: ${message}`);
}
