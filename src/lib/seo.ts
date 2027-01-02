import type { Metadata } from "next";
import { sanitizeExternalUrl } from "@/lib/utils";
import type { Profile } from "@/types/database";

const DEFAULT_SITE_URL = "https://biznexpedia.com";

export const SITE_NAME = "BizNexpedia";
export const SITE_TAGLINE = "Knowledge. Discovery. Professional Identity.";
export const SITE_DEFAULT_DESCRIPTION =
  "India's trusted professional knowledge encyclopedia and discovery platform for Individuals, Businesses, Brands, Organisations, Institutions, and Doctors.";

export function getSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || DEFAULT_SITE_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.hostname === "www.biznexpedia.com") {
      parsed.hostname = "biznexpedia.com";
    }
    return parsed.origin.replace(/\/+$/, "");
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function buildAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${getSiteUrl()}${normalizedPath}`;
}

/**
 * Strips any trailing "| BizNexpedia" / "| BizNexPedia" suffix so Next.js's
 * root title template ("%s | BizNexpedia") never renders the brand name twice.
 */
export function normalizePageTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) return SITE_NAME;
  const cleaned = trimmed.replace(/\s*[|\-–—]\s*BizNex[Pp]edia\s*$/i, "").trim();
  return cleaned || trimmed;
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildPublicMetadata(params: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  ogType?: "website" | "article" | "profile";
  imageUrl?: string | null;
  robots?: Metadata["robots"];
  publishedTime?: string;
  modifiedTime?: string;
}): Metadata {
  const normalizedTitle = normalizePageTitle(params.title);
  const fullTitle = `${normalizedTitle} | ${SITE_NAME}`;
  const cleanDescription = params.description.trim().slice(0, 170);
  const canonicalPath = params.path.startsWith("/") || /^https?:\/\//i.test(params.path)
    ? params.path
    : `/${params.path}`;
  const safeImage = params.imageUrl ? sanitizeExternalUrl(params.imageUrl) : null;
  const resolvedOgImages = safeImage
    ? [{ url: safeImage, alt: normalizedTitle }]
    : [{ url: "/opengraph-image", width: 1200, height: 630, alt: fullTitle }];

  return {
    title: normalizedTitle,
    description: cleanDescription,
    ...(params.keywords && params.keywords.length > 0 ? { keywords: params.keywords } : {}),
    alternates: {
      canonical: canonicalPath,
    },
    ...(params.robots ? { robots: params.robots } : { robots: { index: true, follow: true } }),
    openGraph: {
      type: params.ogType ?? "website",
      locale: "en_IN",
      siteName: SITE_NAME,
      title: fullTitle,
      description: cleanDescription,
      url: canonicalPath,
      images: resolvedOgImages,
      ...(params.ogType === "article"
        ? {
            publishedTime: params.publishedTime,
            modifiedTime: params.modifiedTime,
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: cleanDescription,
      images: safeImage ? [safeImage] : ["/opengraph-image"],
    },
  };
}

export function buildOrganizationJsonLd() {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: SITE_NAME,
    url: siteUrl,
    logo: {
      "@type": "ImageObject",
      url: `${siteUrl}/icon`,
    },
    description: SITE_DEFAULT_DESCRIPTION,
    email: "hello@biznexpedia.com",
    areaServed: "IN",
  };
}

export function buildWebsiteJsonLd() {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: SITE_NAME,
    alternateName: "BizNexPedia",
    url: siteUrl,
    description: SITE_DEFAULT_DESCRIPTION,
    publisher: { "@id": `${siteUrl}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/explore?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: buildAbsoluteUrl(item.path),
    })),
  };
}

export function buildWebPageJsonLd(params: {
  title: string;
  description: string;
  path: string;
  type?: "WebPage" | "CollectionPage" | "AboutPage" | "ContactPage" | "ProfilePage";
}) {
  const siteUrl = getSiteUrl();
  const pageUrl = buildAbsoluteUrl(params.path);
  return {
    "@context": "https://schema.org",
    "@type": params.type ?? "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: normalizePageTitle(params.title),
    description: params.description.trim().slice(0, 200),
    isPartOf: { "@id": `${siteUrl}/#website` },
    inLanguage: "en-IN",
  };
}

export function buildProfileDescription(params: {
  displayName: string;
  categoryName?: string;
  tagline?: string;
  overview?: string;
  city?: string;
  state?: string;
  seoDescription?: string;
}): string {
  const custom = (params.seoDescription ?? "").trim();
  if (custom) return custom.slice(0, 160);

  const tagline = (params.tagline ?? "").trim();
  const overview = (params.overview ?? "").trim();

  if (tagline.length >= 70) {
    return tagline.slice(0, 160);
  }
  if (tagline && overview) {
    return `${tagline} — ${overview}`.slice(0, 160);
  }
  if (overview) {
    return overview.slice(0, 160);
  }
  if (tagline) {
    const loc = [params.city, params.state].filter(Boolean).join(", ");
    const suffix = loc
      ? ` ${params.categoryName || "Profile"} in ${loc} on BizNexpedia.`
      : ` Verified ${params.categoryName || "Profile"} directory listing on BizNexpedia.`;
    return `${tagline}.${suffix}`.slice(0, 160);
  }

  const loc = [params.city, params.state, "India"].filter(Boolean).join(", ");
  return `${params.displayName} — ${params.categoryName || "Profile"} in ${loc} on BizNexpedia.`.slice(
    0,
    160
  );
}

export function buildProfileJsonLd(params: {
  profile: Profile;
  categorySlug?: string | null;
  categoryName?: string | null;
  canDisplayPremiumContact: boolean;
  canonicalPath: string;
}) {
  const { profile, categorySlug, canDisplayPremiumContact, canonicalPath } = params;
  const pageUrl = buildAbsoluteUrl(canonicalPath);
  const siteUrl = getSiteUrl();

  const hasLocality = Boolean(profile.city?.trim() || profile.state?.trim());
  const schemaType =
    categorySlug === "doctor"
      ? "Physician"
      : categorySlug === "individual" ||
        categorySlug === "iac" ||
        categorySlug === "wka"
      ? "Person"
      : categorySlug === "institution"
      ? "EducationalOrganization"
      : (categorySlug === "business" || categorySlug === "brand") && hasLocality
      ? "LocalBusiness"
      : "Organization";

  const imageList = [profile.logo_url, profile.cover_url]
    .map((u) => sanitizeExternalUrl(u))
    .filter((u): u is string => Boolean(u));

  const sameAsList = canDisplayPremiumContact
    ? [
        profile.website_url,
        profile.social_links?.linkedin,
        profile.social_links?.instagram,
        profile.social_links?.facebook,
        profile.social_links?.x,
        profile.social_links?.youtube,
      ]
        .map((u) => sanitizeExternalUrl(u))
        .filter((u): u is string => Boolean(u))
    : [];

  const address =
    hasLocality || (canDisplayPremiumContact && (profile.address_line1 || profile.pin_code))
      ? {
          "@type": "PostalAddress",
          ...(canDisplayPremiumContact && profile.address_line1
            ? { streetAddress: profile.address_line1 }
            : {}),
          ...(profile.city ? { addressLocality: profile.city } : {}),
          ...(profile.state ? { addressRegion: profile.state } : {}),
          ...(canDisplayPremiumContact && profile.pin_code
            ? { postalCode: profile.pin_code }
            : {}),
          addressCountry: profile.country || "India",
        }
      : undefined;

  const formattedPhone =
    canDisplayPremiumContact && profile.public_phone?.trim()
      ? `${profile.public_phone_country_code || "+91"} ${profile.public_phone.trim()}`
      : undefined;

  return {
    "@context": "https://schema.org",
    "@type": schemaType,
    "@id": `${pageUrl}#entity`,
    name: profile.display_name,
    description: buildProfileDescription({
      displayName: profile.display_name,
      categoryName: params.categoryName ?? undefined,
      tagline: profile.tagline,
      overview: profile.overview,
      city: profile.city,
      state: profile.state,
      seoDescription: profile.seo_description,
    }),
    identifier: profile.biznex_id,
    mainEntityOfPage: {
      "@type": "ProfilePage",
      "@id": pageUrl,
      url: pageUrl,
      isPartOf: { "@id": `${siteUrl}/#website` },
    },
    ...(imageList.length > 0 ? { image: imageList } : {}),
    ...(canDisplayPremiumContact && sanitizeExternalUrl(profile.website_url)
      ? { url: sanitizeExternalUrl(profile.website_url) }
      : { url: pageUrl }),
    ...(canDisplayPremiumContact && profile.public_email?.trim()
      ? { email: profile.public_email.trim() }
      : {}),
    ...(formattedPhone ? { telephone: formattedPhone } : {}),
    ...(address ? { address } : {}),
    ...(profile.established_year &&
    schemaType !== "Person" &&
    schemaType !== "Physician"
      ? { foundingDate: String(profile.established_year) }
      : {}),
    ...(sameAsList.length > 0 ? { sameAs: Array.from(new Set(sameAsList)) } : {}),
  };
}
