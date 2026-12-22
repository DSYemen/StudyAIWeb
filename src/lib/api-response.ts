export async function readApiJson<T extends Record<string, unknown>>(
  response: Response,
  fallback: string,
): Promise<T> {
  const text = await response.text();
  let body: unknown;

  try {
    body = JSON.parse(text);
  } catch {
    if (!response.ok) {
      const details = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
      throw new Error(details
        ? `${fallback} (HTTP ${response.status}): ${details}`
        : `${fallback} (HTTP ${response.status}).`);
    }
    throw new Error(`${fallback} استجاب الخادم ببيانات غير صالحة (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const apiError = body && typeof body === "object" && !Array.isArray(body)
      && "error" in body && typeof body.error === "string"
      ? body.error
      : "";
    throw new Error(apiError || `${fallback} (HTTP ${response.status}).`);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error(`${fallback} استجاب الخادم ببيانات غير صالحة (HTTP ${response.status}).`);
  }
  return body as T;
}
