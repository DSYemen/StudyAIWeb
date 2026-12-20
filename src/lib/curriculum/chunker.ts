export type TextChunk = {
  title: string;
  content: string;
  pageNumber: number | null;
  headingLevel: number | null;
};

export function normalizeArabicText(input: string) {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/([ء-ي])-\n(?=[ء-ي])/g, "$1")
    .replace(/\u00a0/g, " ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseMarkdownFrontmatter(input: string) {
  const normalized = normalizeArabicText(input);
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) return { frontmatter: {} as Record<string, string>, body: normalized };

  const frontmatter: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const separator = line.indexOf(":");
    if (separator > 0) {
      const key = line.slice(0, separator).trim().toLowerCase();
      const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
      if (key) frontmatter[key] = value;
    }
  }
  return { frontmatter, body: normalizeArabicText(normalized.slice(match[0].length)) };
}

function markdownToText(markdown: string) {
  return markdown
    .replace(/```(?:[^\n]*)\n([\s\S]*?)```/g, "\n$1\n")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}[ \t]+/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/^[>|]/gm, "")
    .replace(/^[-*_]{3,}$/gm, "")
    .replace(/[*_~]/g, "")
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
  const step = targetWords - overlapWords;
  for (const page of pages) {
    const headingMatches = Array.from(page.text.matchAll(/^#{1,6}[ \t]+(.+?)\s*#*\s*$/gm));
    if (headingMatches.length) {
      const sections = headingMatches.map((match, index) => {
        const start = match.index ?? 0;
        const end = index + 1 < headingMatches.length ? (headingMatches[index + 1].index ?? page.text.length) : page.text.length;
        const heading = match[0].match(/^#{1,6}/)?.[0] ?? "#";
        return {
          title: match[1].trim(),
          level: heading.length,
          content: markdownToText(page.text.slice(start, end)),
        };
      });
      for (const section of sections) {
        const words = normalizeArabicText(section.content).split(/\s+/).filter(Boolean);
        for (let start = 0; start < words.length; start += step) {
          const content = words.slice(start, start + targetWords).join(" ");
          chunks.push({
            title: section.title,
            content,
            pageNumber: page.pageNumber,
            headingLevel: section.level,
          });
          if (start + targetWords >= words.length) break;
        }
      }
      continue;
    }

    const words = normalizeArabicText(markdownToText(page.text)).split(/\s+/).filter(Boolean);
    for (let start = 0; start < words.length; start += step) {
      const content = words.slice(start, start + targetWords).join(" ");
      if (!content) break;
      chunks.push({
        title: page.pageNumber ? `محتوى الكتاب - الصفحة ${page.pageNumber}` : "محتوى الكتاب",
        content,
        pageNumber: page.pageNumber,
        headingLevel: null,
      });
      if (start + targetWords >= words.length) break;
    }
  }
  return chunks;
}
