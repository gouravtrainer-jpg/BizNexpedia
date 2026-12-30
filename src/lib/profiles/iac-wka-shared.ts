import { sanitizeExternalUrl } from "@/lib/utils";
import type { MediaPublicationEntry, ProfileSection } from "@/types/database";

const MIN_ARCHIVE_YEAR = 1900;
const CURRENT_YEAR = new Date().getUTCFullYear();

export function cleanText(raw: unknown, maxLen = 500): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, maxLen);
}

export function parseJsonArrayInput(raw: unknown): { ok: boolean; list: unknown[] } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, list: [] };
  }
  if (Array.isArray(raw)) {
    return { ok: true, list: raw };
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? { ok: true, list: parsed } : { ok: false, list: [] };
    } catch {
      return { ok: false, list: [] };
    }
  }
  return { ok: false, list: [] };
}

export function parseJsonObjectInput(raw: unknown): {
  ok: boolean;
  obj: Record<string, unknown>;
} {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, obj: {} };
  }
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return { ok: true, obj: raw as Record<string, unknown> };
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { ok: true, obj: parsed as Record<string, unknown> };
      }
      return { ok: false, obj: {} };
    } catch {
      return { ok: false, obj: {} };
    }
  }
  return { ok: false, obj: {} };
}

export function toBoolean(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    return normalized === "true" || normalized === "yes" || normalized === "1";
  }
  return false;
}

export function normalizeTagList(raw: unknown, maxItems = 25): string[] {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.filter((v): v is string => typeof v === "string");
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.filter((v): v is string => typeof v === "string");
      } else {
        list = raw.split(",");
      }
    } catch {
      list = raw.split(",");
    }
  }

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const item of list) {
    const clean = item.trim().slice(0, 120);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(clean);
    if (deduped.length >= maxItems) break;
  }
  return deduped;
}

/**
 * Blocks individual video links, shorts, and reels while allowing profile/channel/article URLs.
 */
export function isDisallowedVideoOrReelUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.toLowerCase();

    if (host === "youtu.be") {
      return true;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (
        path.startsWith("/watch") ||
        path.startsWith("/shorts/") ||
        path.startsWith("/live/") ||
        path.startsWith("/embed/") ||
        parsed.searchParams.has("v")
      ) {
        return true;
      }
      return false;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      return true;
    }
    if (host === "instagram.com" || host === "facebook.com" || host === "fb.watch") {
      if (
        host === "fb.watch" ||
        path.includes("/reel/") ||
        path.includes("/reels/") ||
        path.includes("/watch") ||
        path.includes("/videos/")
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeStrictPublicHttpUrl(
  raw: unknown,
  label: string,
  options?: { disallowVideoUrls?: boolean }
): { url: string; error?: string } {
  const s = cleanText(raw, 400);
  if (!s) return { url: "" };
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) && !/^https?:\/\//i.test(s)) {
    return { url: "", error: `${label} must be a valid http(s) URL.` };
  }
  const normalized = sanitizeExternalUrl(s);
  if (!normalized) {
    return { url: "", error: `${label} must be a valid http(s) URL.` };
  }
  if (options?.disallowVideoUrls && isDisallowedVideoOrReelUrl(normalized)) {
    return {
      url: "",
      error: `${label} cannot link to an individual video or reel. Use profile, channel, or article URLs only.`,
    };
  }
  return { url: normalized };
}

export function sanitizeOptionalYear(
  raw: unknown,
  label: string,
  minYear = MIN_ARCHIVE_YEAR,
  maxYear = CURRENT_YEAR + 1
): { year: string; error?: string } {
  const s = raw !== undefined && raw !== null ? String(raw).trim().slice(0, 10) : "";
  if (!s) return { year: "" };
  const n = Number(s);
  if (!Number.isInteger(n) || n < minYear || n > maxYear) {
    return {
      year: "",
      error: `${label} must be a valid year (${minYear}–${maxYear}).`,
    };
  }
  return { year: String(n) };
}

export function sanitizeMediaPublications(raw: unknown): {
  items: MediaPublicationEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Media & Publications data is invalid." };
  if (parsed.list.length > 50) {
    return { items: [], error: "Maximum 50 Media & Publications entries are allowed." };
  }

  const items: MediaPublicationEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 200);
    const publisher = cleanText((row as { publisher?: unknown }).publisher, 180);
    const rawYear = (row as { year?: unknown }).year;
    const rawImage = (row as { imageUrl?: unknown }).imageUrl;
    const rawLink = (row as { link?: unknown }).link;

    if (!title && !publisher && !rawYear && !rawImage && !rawLink) continue;
    if (!title) {
      return {
        items: [],
        error: `Media & Publication #${i + 1}: Media / Publication Title is required.`,
      };
    }

    const yearCheck = sanitizeOptionalYear(rawYear, `Media & Publication #${i + 1} Year`);
    if (yearCheck.error) return { items: [], error: yearCheck.error };

    const imgCheck = sanitizeStrictPublicHttpUrl(rawImage, `Media & Publication #${i + 1} Image`);
    if (imgCheck.error) return { items: [], error: imgCheck.error };

    const linkCheck = sanitizeStrictPublicHttpUrl(rawLink, `Media & Publication #${i + 1} Link`, {
      disallowVideoUrls: true,
    });
    if (linkCheck.error) return { items: [], error: linkCheck.error };

    items.push({
      title,
      publisher,
      year: yearCheck.year,
      imageUrl: imgCheck.url,
      link: linkCheck.url,
    });
  }
  return { items };
}

export function normalizeSlugSegment(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
}

export function slugifySubcategoryLabel(label: string): string {
  return normalizeSlugSegment(label).slice(0, 80);
}

export function extractSectionMetadata(section: Pick<ProfileSection, "metadata_json">): {
  imageUrl: string;
  link: string;
} {
  const meta = (section.metadata_json ?? {}) as Record<string, unknown>;
  const imageUrl = sanitizeExternalUrl(
    typeof meta.imageUrl === "string" ? meta.imageUrl : undefined
  ) ?? "";
  const link = sanitizeExternalUrl(
    typeof meta.link === "string" ? meta.link : undefined
  ) ?? "";
  return { imageUrl, link };
}
