import type {
  CategoryField,
  IacAchievementEntry,
  IacFeaturedWorkEntry,
  IacProfessionalLinks,
  MediaPublicationEntry,
  Profile,
  ProfileFieldValue,
} from "@/types/database";
import {
  cleanText,
  normalizeTagList,
  parseJsonArrayInput,
  parseJsonObjectInput,
  sanitizeMediaPublications,
  sanitizeOptionalYear,
  sanitizeStrictPublicHttpUrl,
  toBoolean,
} from "@/lib/profiles/iac-wka-shared";

/**
 * Corrected IAC Professional Category Dropdown (Version 1.0 + prompt corrections):
 * - Includes "DJ"
 * - Excludes removed "Makeup Artist" and "Hair Stylist"
 * - Includes unified "Salon and Makeup Industry"
 */
export const IAC_PROFESSIONAL_CATEGORY_OPTIONS = [
  "Actor / Actress",
  "Influencer / Content Creator",
  "Singer / Musician",
  "Dancer",
  "Artist / Painter",
  "Salon and Makeup Industry",
  "Fashion Designer",
  "Model",
  "Photographer",
  "Instrument Player",
  "Anchor / Host",
  "Author / Writer",
  "Motivational Speaker",
  "Athlete / Sports Personality",
  "Public Figure",
  "Guinness World Record Holder",
  "DJ",
  "Other",
] as const;

export const IAC_PUBLIC_DISPLAY_ORDER = [
  "Cover & Profile Photo",
  "Name & Category",
  "Professional Headline",
  "Location",
  "About",
  "Professional Journey",
  "Featured Work",
  "Achievements & Recognition",
  "Media & Publications",
  "Professional Links",
  "Additional Information",
] as const;

export const IAC_DECLARATION_TEXT =
  "I confirm that all information, works, achievements, and links provided are accurate and truthful, and I agree to the BizNexPedia Terms & Conditions and Privacy Policy.";

export function sanitizeIacFeaturedWork(raw: unknown): {
  items: IacFeaturedWorkEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Featured Work data is invalid." };
  if (parsed.list.length > 50) {
    return { items: [], error: "Maximum 50 Featured Work entries are allowed." };
  }

  const items: IacFeaturedWorkEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 180);
    const description = cleanText((row as { description?: unknown }).description, 1500);
    const rawImage = (row as { imageUrl?: unknown }).imageUrl;
    const rawLink = (row as { link?: unknown }).link;

    if (!title && !description && !rawImage && !rawLink) continue;
    if (!title) {
      return { items: [], error: `Featured Work #${i + 1}: Work / Project Title is required.` };
    }

    const imgCheck = sanitizeStrictPublicHttpUrl(rawImage, `Featured Work #${i + 1} Image`);
    if (imgCheck.error) return { items: [], error: imgCheck.error };

    const linkCheck = sanitizeStrictPublicHttpUrl(rawLink, `Featured Work #${i + 1} Reference Link`, {
      disallowVideoUrls: true,
    });
    if (linkCheck.error) return { items: [], error: linkCheck.error };

    items.push({
      title,
      description,
      imageUrl: imgCheck.url,
      link: linkCheck.url,
    });
  }
  return { items };
}

export function sanitizeIacAchievements(raw: unknown): {
  items: IacAchievementEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Achievements & Recognition data is invalid." };
  if (parsed.list.length > 50) {
    return { items: [], error: "Maximum 50 Achievements & Recognition entries are allowed." };
  }

  const items: IacAchievementEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 200);
    const organization = cleanText((row as { organization?: unknown }).organization, 180);
    const rawYear = (row as { year?: unknown }).year;
    const description = cleanText((row as { description?: unknown }).description, 1500);
    const rawImage = (row as { imageUrl?: unknown }).imageUrl;
    const rawLink = (row as { link?: unknown }).link;

    if (!title && !organization && !rawYear && !description && !rawImage && !rawLink) continue;
    if (!title) {
      return {
        items: [],
        error: `Achievement #${i + 1}: Achievement / Award Title is required.`,
      };
    }

    const yearCheck = sanitizeOptionalYear(rawYear, `Achievement #${i + 1} Year`);
    if (yearCheck.error) return { items: [], error: yearCheck.error };

    const imgCheck = sanitizeStrictPublicHttpUrl(
      rawImage,
      `Achievement #${i + 1} Certificate Image`
    );
    if (imgCheck.error) return { items: [], error: imgCheck.error };

    const linkCheck = sanitizeStrictPublicHttpUrl(
      rawLink,
      `Achievement #${i + 1} Reference Link`,
      { disallowVideoUrls: true }
    );
    if (linkCheck.error) return { items: [], error: linkCheck.error };

    items.push({
      title,
      organization,
      year: yearCheck.year,
      description,
      imageUrl: imgCheck.url,
      link: linkCheck.url,
    });
  }
  return { items };
}

export function sanitizeIacProfessionalLinks(raw: unknown): {
  links: IacProfessionalLinks;
  error?: string;
} {
  const parsed = parseJsonObjectInput(raw);
  if (!parsed.ok) {
    return { links: {}, error: "Professional Links data is invalid." };
  }

  const fieldDefs: Array<{
    key: keyof IacProfessionalLinks;
    label: string;
    disallowVideoUrls: boolean;
  }> = [
    { key: "website", label: "Official Website", disallowVideoUrls: true },
    { key: "instagram", label: "Instagram Profile", disallowVideoUrls: true },
    { key: "facebook", label: "Facebook Profile / Page", disallowVideoUrls: true },
    { key: "linkedin", label: "LinkedIn Profile", disallowVideoUrls: true },
    { key: "youtubeChannel", label: "YouTube Channel", disallowVideoUrls: true },
    { key: "otherLink", label: "Other Professional Link", disallowVideoUrls: true },
  ];

  const out: IacProfessionalLinks = {};
  for (const def of fieldDefs) {
    const res = sanitizeStrictPublicHttpUrl(parsed.obj[def.key], def.label, {
      disallowVideoUrls: def.disallowVideoUrls,
    });
    if (res.error) return { links: {}, error: res.error };
    if (res.url) {
      out[def.key] = res.url;
    }
  }
  return { links: out };
}

export function normalizeIacFieldValues(
  raw: Record<string, unknown>,
  options?: { approvedCategoryLabels?: string[] }
): {
  fieldValues: Record<string, unknown>;
  pendingCustomCategory?: string;
  error?: string;
} {
  const popularName = cleanText(raw.popular_name, 140);
  const rawCategory = cleanText(raw.professional_category, 140);
  const customCategory = cleanText(raw.custom_category, 140);
  const approvedCustomCategory = cleanText(raw.approved_custom_category, 140);

  if (rawCategory && rawCategory !== "Other") {
    const allowedSet = new Set<string>([
      ...IAC_PROFESSIONAL_CATEGORY_OPTIONS,
      ...(options?.approvedCategoryLabels ?? []),
    ]);
    if (!allowedSet.has(rawCategory)) {
      return {
        fieldValues: {},
        error: `Selected Professional Category "${rawCategory}" is not an active approved category.`,
      };
    }
  }

  const shortIntro = cleanText(raw.short_intro, 1200);
  const areaOfExpertise = cleanText(raw.area_of_expertise, 240);
  const knownFor = cleanText(raw.known_for, 300);
  const professionalJourney = cleanText(raw.professional_journey, 6000);

  const featuredRes = sanitizeIacFeaturedWork(raw.featured_work);
  if (featuredRes.error) return { fieldValues: {}, error: featuredRes.error };

  const achievementsRes = sanitizeIacAchievements(raw.achievements_recognition);
  if (achievementsRes.error) return { fieldValues: {}, error: achievementsRes.error };

  const mediaRes = sanitizeMediaPublications(raw.media_publications);
  if (mediaRes.error) return { fieldValues: {}, error: mediaRes.error };

  const linksRes = sanitizeIacProfessionalLinks(raw.professional_links);
  if (linksRes.error) return { fieldValues: {}, error: linksRes.error };

  const seoKeywords = normalizeTagList(raw.seo_keywords, 30);
  const declarationAccepted = toBoolean(raw.declaration_accepted);

  const normalized: Record<string, unknown> = {
    popular_name: popularName,
    professional_category: rawCategory,
    custom_category: rawCategory === "Other" ? customCategory : "",
    approved_custom_category: approvedCustomCategory,
    short_intro: shortIntro,
    area_of_expertise: areaOfExpertise,
    known_for: knownFor,
    professional_journey: professionalJourney,
    featured_work: featuredRes.items,
    achievements_recognition: achievementsRes.items,
    media_publications: mediaRes.items,
    professional_links: linksRes.links,
    seo_keywords: seoKeywords,
    declaration_accepted: declarationAccepted,
  };

  const pendingCustomCategory =
    rawCategory === "Other" && customCategory ? customCategory : undefined;

  return {
    fieldValues: normalized,
    pendingCustomCategory,
  };
}

export function validateIacSubmission(input: {
  displayName: string;
  tagline: string;
  overview: string;
  description: string;
  city: string;
  state: string;
  country: string;
  logoUrl: string;
  slug?: string;
  fieldValues: Record<string, unknown>;
  sections?: Array<{ title?: string; content?: string; metadata_json?: Record<string, unknown> }>;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const fv = input.fieldValues;

  if (!cleanText(input.displayName, 160) || cleanText(input.displayName, 160).length < 2) {
    errors.push("Full Name is required.");
  }
  const profCat = cleanText(fv.professional_category, 140);
  if (!profCat) {
    errors.push("Professional Category is required.");
  } else if (profCat === "Other" && !cleanText(fv.custom_category, 140)) {
    errors.push("Specify Category is mandatory when Professional Category is Other.");
  }
  if (!cleanText(input.tagline, 220)) {
    errors.push("Profile Headline is required.");
  }
  if (!cleanText(input.city, 100)) {
    errors.push("City is required.");
  }
  if (!cleanText(input.state, 100)) {
    errors.push("State is required.");
  }
  if (!cleanText(input.country, 80)) {
    errors.push("Country is required.");
  }
  if (!cleanText(input.logoUrl, 400)) {
    errors.push("Profile Photo is required for IAC profiles.");
  }
  const shortIntro = cleanText(fv.short_intro, 1200) || cleanText(input.overview, 1500);
  if (!shortIntro || shortIntro.length < 10) {
    errors.push("Short Introduction is required (minimum 10 characters).");
  }
  if (!cleanText(input.description, 15000) || cleanText(input.description, 15000).length < 20) {
    errors.push("Professional Biography is required (minimum 20 characters).");
  }
  if (!cleanText(fv.area_of_expertise, 240)) {
    errors.push("Area of Expertise is required.");
  }
  if (input.slug !== undefined && !cleanText(input.slug, 140)) {
    errors.push("Profile URL Slug is required.");
  }
  if (!toBoolean(fv.declaration_accepted)) {
    errors.push("Please accept the Information Accuracy Declaration before submitting.");
  }

  for (let i = 0; i < (input.sections ?? []).length; i += 1) {
    const sec = input.sections![i];
    if (!cleanText(sec.title, 120) || !cleanText(sec.content, 8000)) {
      errors.push(`Additional Information #${i + 1}: Section Title and Description are required.`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export interface IacPublicViewData {
  popularName: string;
  professionalCategoryDisplay: string;
  isUnapprovedCustomCategory: boolean;
  shortIntro: string;
  professionalBiography: string;
  areaOfExpertise: string;
  knownFor: string;
  professionalJourney: string;
  featuredWork: IacFeaturedWorkEntry[];
  achievements: IacAchievementEntry[];
  mediaPublications: MediaPublicationEntry[];
  professionalLinks: IacProfessionalLinks;
}

export function extractIacViewData(
  profile: Profile,
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>,
  options?: { includeUnapprovedCustomCategory?: boolean }
): IacPublicViewData {
  const byKey = new Map<string, ProfileFieldValue>();
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (key) byKey.set(key, fv);
  }

  const getText = (key: string): string => {
    const row = byKey.get(key);
    return typeof row?.value_text === "string" ? row.value_text.trim() : "";
  };

  const rawCategory = getText("professional_category");
  const approvedCustomCategory = getText("approved_custom_category");
  const pendingCustomCategory = getText("custom_category");

  let professionalCategoryDisplay = rawCategory;
  let isUnapprovedCustomCategory = false;

  if (rawCategory === "Other") {
    if (approvedCustomCategory) {
      professionalCategoryDisplay = approvedCustomCategory;
    } else if (options?.includeUnapprovedCustomCategory && pendingCustomCategory) {
      professionalCategoryDisplay = `${pendingCustomCategory} (Pending Admin Approval)`;
      isUnapprovedCustomCategory = true;
    } else {
      // Never auto-publish an unapproved custom category
      professionalCategoryDisplay = "Influencer, Artist & Celebrity";
      isUnapprovedCustomCategory = true;
    }
  }

  const featuredRes = sanitizeIacFeaturedWork(byKey.get("featured_work")?.value_json);
  const achievementsRes = sanitizeIacAchievements(byKey.get("achievements_recognition")?.value_json);
  const mediaRes = sanitizeMediaPublications(byKey.get("media_publications")?.value_json);
  const linksRes = sanitizeIacProfessionalLinks(byKey.get("professional_links")?.value_json);

  return {
    popularName: getText("popular_name"),
    professionalCategoryDisplay: professionalCategoryDisplay || "Influencer, Artist & Celebrity",
    isUnapprovedCustomCategory,
    shortIntro: getText("short_intro") || profile.overview,
    professionalBiography: profile.description,
    areaOfExpertise: getText("area_of_expertise"),
    knownFor: getText("known_for"),
    professionalJourney: getText("professional_journey"),
    featuredWork: featuredRes.items,
    achievements: achievementsRes.items,
    mediaPublications: mediaRes.items,
    professionalLinks: linksRes.links,
  };
}
