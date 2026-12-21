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

/**
 * Strips all HTML tags for plain-text comments, reviews, and word counting.
 */
export function stripHtmlToPlainText(input: string): string {
  return input
    .replace(/\u0000/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function estimateReadingMinutes(htmlContent: string): number {
  const plain = stripHtmlToPlainText(htmlContent);
  if (!plain) return 1;
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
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
