export type TextChunk = { title: string; content: string; pageNumber: number | null };

export function normalizeArabicText(input: string) {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/([ء-ي])-\n(?=[ء-ي])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkPages(
  pages: Array<{ pageNumber: number | null; text: string }>,
  targetWords = 420,
  overlapWords = 70,
): TextChunk[] {
  if (targetWords < 100 || overlapWords < 0 || overlapWords >= targetWords) {
    throw new Error("إعدادات التقطيع غير صالحة.");
  }

  const chunks: TextChunk[] = [];
  for (const page of pages) {
    const words = normalizeArabicText(page.text).split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const step = targetWords - overlapWords;
    for (let start = 0; start < words.length; start += step) {
      const content = words.slice(start, start + targetWords).join(" ");
      if (!content) break;
      chunks.push({
        title: page.pageNumber ? `محتوى الكتاب - الصفحة ${page.pageNumber}` : "محتوى الكتاب",
        content,
        pageNumber: page.pageNumber,
      });
      if (start + targetWords >= words.length) break;
    }
  }
  return chunks;
}
