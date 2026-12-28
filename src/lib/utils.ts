import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalizes a WhatsApp phone number or URL into a safe, working wa.me / HTTPS URL.
 * Prevents "+91..." phone inputs from becoming invalid "https://+91.../" URLs.
 */
export function buildWhatsappHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const strippedProto = trimmed.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (/^\+?[0-9\s\-().]+$/.test(strippedProto)) {
    let digits = strippedProto.replace(/[^0-9]/g, "");
    if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
      digits = `91${digits.slice(1)}`;
    } else if (digits.length === 10 && /^[6-9]/.test(digits)) {
      digits = `91${digits}`;
    }
    return digits.length >= 6 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const parsed = sanitizeExternalUrl(trimmed);
  if (!parsed) return null;
  try {
    const host = new URL(parsed).hostname;
    if (!host || host.startsWith("+") || !host.includes(".") || /^[0-9.]+$/.test(host)) {
      return null;
    }
  } catch {
    return null;
  }
  return parsed;
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anon &&
      !url.includes("your-project-ref") &&
      !anon.includes("your-supabase")
  );
}
