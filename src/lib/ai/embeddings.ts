import "server-only";

import { GoogleGenAI } from "@google/genai";

export async function generateEmbedding(text: string, taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("يرجى ضبط GEMINI_API_KEY لتفعيل البحث والتضمينات.");
  const ai = new GoogleGenAI({ apiKey });
  const result = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text.slice(0, 8000),
    config: { taskType, outputDimensionality: 768 },
  });
  const values = result.embeddings?.[0]?.values;
  if (!values || values.length !== 768) throw new Error("أعاد مزود التضمينات نتيجة غير متوافقة مع vector(768).");
  return values;
}
