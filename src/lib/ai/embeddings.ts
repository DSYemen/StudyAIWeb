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
  let lastError: unknown;
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const result = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: texts.map((text) => text.slice(0, 8000)),
        config: { taskType, outputDimensionality: 1536 },
      });
      const embeddings = result.embeddings?.map((embedding) => embedding.values) ?? [];
      if (embeddings.length !== texts.length || embeddings.some((values) => !values || values.length !== 1536)) {
        throw new Error("أعاد مزود التضمينات نتيجة غير متوافقة مع vector(1536).");
      }
      return embeddings as number[][];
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
