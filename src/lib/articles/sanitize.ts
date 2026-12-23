/**
 * Zero-dependency strict allowlist HTML sanitizer, reading time estimator,
 * and plain-text / bot-detection helpers for the BizNexpedia Articles module.
 */

const ALLOWED_TAGS = new Set([
  "h2",
  "h3",
  "h4",
  "p",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "img",
  "figure",
  "figcaption",
]);

const VOID_TAGS = new Set(["br", "hr", "img"]);
const DANGEROUS_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_SELF_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)[^>]*\/?\s*>/gi;

export function sanitizeSafeHttpUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function extractAttr(attrsText: string, attrName: string): string | null {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`,
    "i"
  );
  const match = attrsText.match(re);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "").trim() : null;
}

/**
 * Sanitizes rich-text HTML strictly against ALLOWED_TAGS and safe attributes.
 * Strips all scripts, iframes, SVGs, event handlers (on*), styles, and javascript:/data: URLs.
 */
export function sanitizeArticleHtml(rawHtml: string): string {
  if (!rawHtml) return "";

  const withoutDangerous = rawHtml
    .replace(/\u0000/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(DANGEROUS_BLOCK_RE, "")
    .replace(DANGEROUS_SELF_RE, "");

  return withoutDangerous.replace(
    /<(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g,
    (_full, closingSlash: string, rawTagName: string, attrsText: string) => {
      const tag = rawTagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }

      if (closingSlash === "/") {
        return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      }

      if (tag === "a") {
        const href = sanitizeSafeHttpUrl(extractAttr(attrsText, "href"));
        if (!href) {
          return "<a>";
        }
        return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer nofollow">`;
      }

      if (tag === "img") {
        const src = sanitizeSafeHttpUrl(extractAttr(attrsText, "src"));
        if (!src) {
          return "";
        }
        const alt = extractAttr(attrsText, "alt") ?? "";
        const title = extractAttr(attrsText, "title");
        return title
          ? `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" title="${escapeAttr(title)}" />`
          : `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" />`;
      }

      if (VOID_TAGS.has(tag)) {
        return `<${tag} />`;
      }

      return `<${tag}>`;
    }
  );
}

export const DEFAULT_READING_WPM = 200;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    });
}

function collectStructuredJsonText(node: unknown, chunks: string[]): void {
  if (node == null) return;
  if (typeof node === "string") {
    const trimmed = node.trim();
    if (trimmed) chunks.push(trimmed);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectStructuredJsonText(item, chunks);
    }
    return;
  }
  if (typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (typeof record.text === "string") chunks.push(record.text);
    if (typeof record.title === "string") chunks.push(record.title);
    if (typeof record.caption === "string") chunks.push(record.caption);
    if (record.data && typeof record.data === "object") {
      collectStructuredJsonText(record.data, chunks);
    }
    if (record.content) collectStructuredJsonText(record.content, chunks);
    if (record.blocks) collectStructuredJsonText(record.blocks, chunks);
    if (record.items) collectStructuredJsonText(record.items, chunks);
  }
}

/**
 * Strips HTML tags to plain text for plain-text comments, reviews, and summaries.
 */
export function stripHtmlToPlainText(input: string): string {
  return input
    .replace(/\u0000/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts complete readable text for reading-time calculation:
 * removes non-readable blocks (<script>, <style>, <noscript>, <svg>, comments),
 * strips HTML tags, decodes HTML entities, and extracts readable text from JSON blocks.
 */
export function extractReadableTextForReadingTime(input: unknown): string {
  if (input == null) return "";

  let raw = "";
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (
      (trimmed.startsWith("{") || trimmed.startsWith("[")) &&
      (trimmed.includes('"blocks"') || trimmed.includes('"content"') || trimmed.includes('"text"'))
    ) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        const jsonChunks: string[] = [];
        collectStructuredJsonText(parsed, jsonChunks);
        raw = jsonChunks.join(" ");
      } catch {
        raw = input;
      }
    } else {
      raw = input;
    }
  } else {
    const jsonChunks: string[] = [];
    collectStructuredJsonText(input, jsonChunks);
    raw = jsonChunks.join(" ");
  }

  const withoutNonReadable = raw
    .replace(/\u0000/g, "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(DANGEROUS_BLOCK_RE, " ")
    .replace(DANGEROUS_SELF_RE, " ")
    .replace(/<\s*noscript[^>]*>[\s\S]*?<\s*\/\s*noscript\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");

  return decodeHtmlEntities(withoutNonReadable)
    .replace(/\s+/g, " ")
    .trim();
}

export interface ReadingTimeInput {
  title?: string | null;
  subtitle?: string | null;
  summary?: string | null;
  contentHtml?: string | null;
  contentJson?: unknown;
}

/**
 * Centralized dynamic article reading time calculation (~200 WPM).
 * Includes title, subtitle/introduction, summary, headings, paragraphs,
 * list items, and structured content while stripping HTML/scripts/styles.
 * Always rounds up to a whole minute with a minimum of 1 minute.
 */
export function calculateReadingTime(
  content: string | ReadingTimeInput,
  wordsPerMinute = DEFAULT_READING_WPM
): number {
  const safeWpm = wordsPerMinute >= 100 && wordsPerMinute <= 400 ? wordsPerMinute : DEFAULT_READING_WPM;

  const combinedText =
    typeof content === "string"
      ? extractReadableTextForReadingTime(content)
      : [
          extractReadableTextForReadingTime(content.title),
          extractReadableTextForReadingTime(content.subtitle),
          extractReadableTextForReadingTime(content.summary),
          extractReadableTextForReadingTime(content.contentHtml),
          content.contentJson ? extractReadableTextForReadingTime(content.contentJson) : "",
        ]
          .filter(Boolean)
          .join(" ")
          .trim();

  if (!combinedText) return 1;
  const words = combinedText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / safeWpm));
}

export function estimateReadingMinutes(htmlContent: string): number {
  return calculateReadingTime(htmlContent);
}

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests/i;

export function isLikelyBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent || userAgent.trim().length < 8) return true;
  return BOT_UA_PATTERN.test(userAgent);
}

export interface ArticleTocEntry {
  id: string;
  text: string;
  level: 2 | 3 | 4;
}

/**
 * Generates deterministic safe heading IDs and extracts a Table of Contents
 * from already-sanitized article HTML.
 */
export function buildArticleTocAndHtml(sanitizedHtml: string): {
  html: string;
  toc: ArticleTocEntry[];
} {
  if (!sanitizedHtml) return { html: "", toc: [] };

  const toc: ArticleTocEntry[] = [];
  const usedIds = new Map<string, number>();

  const html = sanitizedHtml.replace(
    /<(h[2-4])>([\s\S]*?)<\/\1>/gi,
    (_full, tag: string, inner: string) => {
      const levelNum = Number(tag.slice(1)) as 2 | 3 | 4;
      const plain = stripHtmlToPlainText(inner);
      if (!plain) return `<${tag}>${inner}</${tag}>`;

      const baseSlug =
        plain
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, "")
          .trim()
          .replace(/\s+/g, "-")
          .slice(0, 48) || "section";

      const seen = usedIds.get(baseSlug) ?? 0;
      usedIds.set(baseSlug, seen + 1);
      const id = seen === 0 ? `sec-${baseSlug}` : `sec-${baseSlug}-${seen + 1}`;

      toc.push({ id, text: plain, level: levelNum });
      return `<${tag} id="${id}">${inner}</${tag}>`;
    }
  );

  return { html, toc };
}

/**
 * Verifies actual file magic bytes against an allowlisted MIME image type.
 * Rejects SVG, HTML, executables, ZIP archives, and mismatched headers.
 */
export function validateImageMagicBytes(
  bytes: Uint8Array,
  declaredMime: string
): { valid: boolean; reason?: string } {
  if (!bytes || bytes.length < 12) {
    return { valid: false, reason: "Image file is empty or truncated." };
  }

  // Reject text-based XML/SVG/HTML signatures regardless of MIME header
  const headAscii = Buffer.from(bytes.subarray(0, Math.min(256, bytes.length)))
    .toString("utf8")
    .trimStart()
    .toLowerCase();
  if (
    headAscii.startsWith("<svg") ||
    headAscii.startsWith("<?xml") ||
    headAscii.startsWith("<!doctype") ||
    headAscii.startsWith("<html") ||
    headAscii.startsWith("<script")
  ) {
    return { valid: false, reason: "Executable, HTML, or SVG markup payloads are strictly prohibited." };
  }

  if (declaredMime === "image/jpeg") {
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return isJpeg
      ? { valid: true }
      : { valid: false, reason: "File bytes do not match a valid JPEG signature." };
  }

  if (declaredMime === "image/png") {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const isPng = sig.every((b, idx) => bytes[idx] === b);
    return isPng
      ? { valid: true }
      : { valid: false, reason: "File bytes do not match a valid PNG signature." };
  }

  if (declaredMime === "image/webp") {
    const isRiff =
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    const isWebp =
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return isRiff && isWebp
      ? { valid: true }
      : { valid: false, reason: "File bytes do not match a valid WebP signature." };
  }

  return { valid: false, reason: "Unsupported image format." };
}
