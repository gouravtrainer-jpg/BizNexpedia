import type { EditorialStatus, PublicationStatus } from "@/types/database";

const DEFAULT_PRODUCTION_APP_URL = "https://biznexpedia.com";

/**
 * Resolves the canonical public application URL from configuration,
 * never hardcoding localhost.
 */
export function getConfiguredAppUrl(overrideUrl?: string): string {
  const candidate =
    overrideUrl?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    DEFAULT_PRODUCTION_APP_URL;

  const normalized = candidate.replace(/\/+$/, "");
  return normalized || DEFAULT_PRODUCTION_APP_URL;
}

/**
 * Only approved, published profiles with a valid slug may be publicly shared.
 * Draft, submitted, under-review, rejected, and unpublished profiles must
 * never expose private preview URLs or public share links.
 */
export function isProfileEligibleForPublicSharing(profile: {
  editorial_status: EditorialStatus;
  publication_status: PublicationStatus;
  slug?: string | null;
}): boolean {
  return (
    profile.publication_status === "published" &&
    profile.editorial_status === "approved" &&
    Boolean(profile.slug && profile.slug.trim().length > 0)
  );
}

/**
 * Builds the canonical public profile URL (/profiles/[slug]).
 */
export function buildPublicProfileUrl(slug: string, appUrl?: string): string {
  const cleanSlug = slug.trim().replace(/^\/+/, "");
  return `${getConfiguredAppUrl(appUrl)}/profiles/${encodeURIComponent(cleanSlug)}`;
}

/**
 * Builds properly encoded social sharing URLs for a published profile.
 */
export function buildProfileShareLinks(params: {
  displayName: string;
  slug: string;
  tagline?: string | null;
  appUrl?: string;
}): {
  publicUrl: string;
  whatsappUrl: string;
  linkedinUrl: string;
  facebookUrl: string;
} {
  const publicUrl = buildPublicProfileUrl(params.slug, params.appUrl);
  const cleanName = params.displayName.trim() || "BizNexpedia Profile";
  const cleanTagline = params.tagline?.trim();
  const whatsappMessage = cleanTagline
    ? `${cleanName} — ${cleanTagline} | BizNexpedia\n${publicUrl}`
    : `${cleanName} on BizNexpedia\n${publicUrl}`;

  return {
    publicUrl,
    whatsappUrl: `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappMessage)}`,
    linkedinUrl: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(publicUrl)}`,
    facebookUrl: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(publicUrl)}`,
  };
}
