import type {
  CategoryField,
  MediaPublicationEntry,
  Profile,
  ProfileFieldValue,
  WkaAchievementEntry,
  WkaGuardianRelationship,
  WkaTalentShowcaseEntry,
} from "@/types/database";
import {
  cleanText,
  normalizeTagList,
  parseJsonArrayInput,
  sanitizeMediaPublications,
  sanitizeOptionalYear,
  sanitizeStrictPublicHttpUrl,
  toBoolean,
} from "@/lib/profiles/iac-wka-shared";

export const WKA_TALENT_CATEGORY_OPTIONS = [
  "Academic Excellence",
  "Sports",
  "Singing / Music",
  "Instrument Playing",
  "Dance",
  "Drawing / Painting / Art",
  "Acting / Entertainment",
  "Science & Technology",
  "Innovation & Invention",
  "Coding / Robotics",
  "Literature / Writing",
  "Public Speaking",
  "Entrepreneurship",
  "Social Achievement",
  "Exceptional Talent",
  "National Record Holder",
  "World Record Holder",
  "Other",
] as const;

export const WKA_GUARDIAN_RELATIONSHIPS: readonly WkaGuardianRelationship[] = [
  "Father",
  "Mother",
  "Legal Guardian",
  "Other",
] as const;

export const WKA_PUBLIC_DISPLAY_ORDER = [
  "Cover & Profile Photo",
  "Name & Category",
  "Achievement Headline",
  "Birth Year & Location",
  "About",
  "Talent Journey",
  "Area of Excellence",
  "Achievements & Recognition",
  "Talent Showcase",
  "Media & Publications",
  "Additional Information",
] as const;

export const WKA_DECLARATION_TEXT =
  "I confirm that all details, achievements, showcase works, and consents provided for this young achiever are truthful and verified, and I accept the BizNexPedia Terms & Conditions and Privacy Policy.";

export const WKA_PROFILE_CONSENT_LABEL =
  "I, as parent or legal guardian, grant consent for this young achiever's public encyclopedia profile to be reviewed and published on BizNexPedia.";

export const WKA_IMAGE_CONSENT_LABEL =
  "I grant consent for the uploaded photographs and achievement images to be published on BizNexPedia alongside this profile.";

export function getWkaBirthYearOptions(): number[] {
  const current = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = current - 2; y >= current - 25; y -= 1) {
    years.push(y);
  }
  return years;
}

const RELATIONSHIP_SET = new Set<string>(WKA_GUARDIAN_RELATIONSHIPS);

export function sanitizeWkaAchievements(raw: unknown): {
  items: WkaAchievementEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Achievements & Recognition data is invalid." };
  if (parsed.list.length > 50) {
    return { items: [], error: "Maximum 50 Achievements & Recognition entries are allowed." };
  }

  const items: WkaAchievementEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 200);
    const competitionName = cleanText((row as { competitionName?: unknown }).competitionName, 180);
    const organization = cleanText((row as { organization?: unknown }).organization, 180);
    const rawYear = (row as { year?: unknown }).year;
    const rankOrResult = cleanText((row as { rankOrResult?: unknown }).rankOrResult, 140);
    const description = cleanText((row as { description?: unknown }).description, 1500);
    const rawImage = (row as { imageUrl?: unknown }).imageUrl;
    const rawLink = (row as { link?: unknown }).link;

    if (
      !title &&
      !competitionName &&
      !organization &&
      !rawYear &&
      !rankOrResult &&
      !description &&
      !rawImage &&
      !rawLink
    ) {
      continue;
    }

    if (!title) {
      return {
        items: [],
        error: `Achievement #${i + 1}: Achievement Title is required.`,
      };
    }

    const yearCheck = sanitizeOptionalYear(rawYear, `Achievement #${i + 1} Year`);
    if (yearCheck.error) return { items: [], error: yearCheck.error };

    const imgCheck = sanitizeStrictPublicHttpUrl(
      rawImage,
      `Achievement #${i + 1} Award / Certificate Image`
    );
    if (imgCheck.error) return { items: [], error: imgCheck.error };

    const linkCheck = sanitizeStrictPublicHttpUrl(
      rawLink,
      `Achievement #${i + 1} Official Reference Link`,
      { disallowVideoUrls: true }
    );
    if (linkCheck.error) return { items: [], error: linkCheck.error };

    items.push({
      title,
      competitionName,
      organization,
      year: yearCheck.year,
      rankOrResult,
      description,
      imageUrl: imgCheck.url,
      link: linkCheck.url,
    });
  }
  return { items };
}

export function sanitizeWkaTalentShowcase(raw: unknown): {
  items: WkaTalentShowcaseEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Talent Showcase data is invalid." };
  if (parsed.list.length > 50) {
    return { items: [], error: "Maximum 50 Talent Showcase entries are allowed." };
  }

  const items: WkaTalentShowcaseEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 180);
    const description = cleanText((row as { description?: unknown }).description, 1500);
    const rawImage = (row as { imageUrl?: unknown }).imageUrl;
    const rawLink = (row as { link?: unknown }).link;

    if (!title && !description && !rawImage && !rawLink) continue;
    if (!title) {
      return {
        items: [],
        error: `Talent Showcase #${i + 1}: Talent / Work Title is required.`,
      };
    }

    const imgCheck = sanitizeStrictPublicHttpUrl(rawImage, `Talent Showcase #${i + 1} Image`);
    if (imgCheck.error) return { items: [], error: imgCheck.error };

    const linkCheck = sanitizeStrictPublicHttpUrl(
      rawLink,
      `Talent Showcase #${i + 1} Reference Link`,
      { disallowVideoUrls: true }
    );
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

export function normalizeWkaFieldValues(
  raw: Record<string, unknown>,
  options?: { approvedCategoryLabels?: string[] }
): {
  fieldValues: Record<string, unknown>;
  pendingCustomCategory?: string;
  error?: string;
} {
  const popularName = cleanText(raw.popular_name, 140);
  const rawCategory = cleanText(raw.talent_category, 140);
  const customCategory = cleanText(raw.custom_category, 140);
  const approvedCustomCategory = cleanText(raw.approved_custom_category, 140);

  if (rawCategory && rawCategory !== "Other") {
    const allowedSet = new Set<string>([
      ...WKA_TALENT_CATEGORY_OPTIONS,
      ...(options?.approvedCategoryLabels ?? []),
    ]);
    if (!allowedSet.has(rawCategory)) {
      return {
        fieldValues: {},
        error: `Selected Talent Category "${rawCategory}" is not an active approved category.`,
      };
    }
  }

  const currentYear = new Date().getUTCFullYear();
  const birthYearCheck = sanitizeOptionalYear(
    raw.birth_year,
    "Birth Year",
    currentYear - 25,
    currentYear - 1
  );
  if (birthYearCheck.error) {
    return { fieldValues: {}, error: birthYearCheck.error };
  }

  const shortIntro = cleanText(raw.short_intro, 1200);
  const areaOfExcellence = cleanText(raw.area_of_excellence, 240);
  const keySkills = normalizeTagList(raw.key_skills, 25);
  const talentJourney = cleanText(raw.talent_journey, 6000);
  const futureAspirations = cleanText(raw.future_aspirations, 3000);

  const achievementsRes = sanitizeWkaAchievements(raw.achievements_recognition);
  if (achievementsRes.error) return { fieldValues: {}, error: achievementsRes.error };

  const showcaseRes = sanitizeWkaTalentShowcase(raw.talent_showcase);
  if (showcaseRes.error) return { fieldValues: {}, error: showcaseRes.error };

  const mediaRes = sanitizeMediaPublications(raw.media_publications);
  if (mediaRes.error) return { fieldValues: {}, error: mediaRes.error };

  // Section 7 — Parent / Guardian Consent (PRIVATE ONLY)
  const guardianName = cleanText(raw.guardian_name, 160);
  const guardianRelationship = cleanText(raw.guardian_relationship, 60);
  if (guardianRelationship && !RELATIONSHIP_SET.has(guardianRelationship)) {
    return { fieldValues: {}, error: "Invalid guardian relationship option." };
  }
  const guardianRelationshipOther =
    guardianRelationship === "Other" ? cleanText(raw.guardian_relationship_other, 100) : "";

  const guardianEmail = cleanText(raw.guardian_email, 180).toLowerCase();
  if (guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
    return { fieldValues: {}, error: "Parent / Guardian Email Address is invalid." };
  }

  const guardianMobile = cleanText(raw.guardian_mobile, 24);
  if (guardianMobile && !/^\+?[0-9\-\s]{7,18}$/.test(guardianMobile)) {
    return { fieldValues: {}, error: "Parent / Guardian Mobile Number is invalid." };
  }

  const guardianProfileConsent = toBoolean(raw.guardian_profile_consent);
  const guardianImageConsent = toBoolean(raw.guardian_image_consent);
  const seoKeywords = normalizeTagList(raw.seo_keywords, 30);
  const declarationAccepted = toBoolean(raw.declaration_accepted);

  const normalized: Record<string, unknown> = {
    popular_name: popularName,
    talent_category: rawCategory,
    custom_category: rawCategory === "Other" ? customCategory : "",
    approved_custom_category: approvedCustomCategory,
    birth_year: birthYearCheck.year,
    short_intro: shortIntro,
    area_of_excellence: areaOfExcellence,
    key_skills: keySkills,
    talent_journey: talentJourney,
    future_aspirations: futureAspirations,
    achievements_recognition: achievementsRes.items,
    talent_showcase: showcaseRes.items,
    media_publications: mediaRes.items,
    guardian_name: guardianName,
    guardian_relationship: guardianRelationship,
    guardian_relationship_other: guardianRelationshipOther,
    guardian_email: guardianEmail,
    guardian_mobile: guardianMobile,
    guardian_profile_consent: guardianProfileConsent,
    guardian_image_consent: guardianImageConsent,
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

export function validateWkaSubmission(input: {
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
  sections?: Array<{ title?: string; content?: string }>;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const fv = input.fieldValues;

  if (!cleanText(input.displayName, 160) || cleanText(input.displayName, 160).length < 2) {
    errors.push("Full Name is required.");
  }
  const talentCat = cleanText(fv.talent_category, 140);
  if (!talentCat) {
    errors.push("Talent / Achievement Category is required.");
  } else if (talentCat === "Other" && !cleanText(fv.custom_category, 140)) {
    errors.push("Specify Category is mandatory when Talent Category is Other.");
  }
  if (!cleanText(input.tagline, 220)) {
    errors.push("Profile Headline is required.");
  }
  if (!cleanText(String(fv.birth_year ?? ""), 10)) {
    errors.push("Birth Year is required.");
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
    errors.push("Profile Photo is required for WKA profiles.");
  }

  const shortIntro = cleanText(fv.short_intro, 1200) || cleanText(input.overview, 1500);
  if (!shortIntro || shortIntro.length < 10) {
    errors.push("Short Introduction is required (minimum 10 characters).");
  }
  if (!cleanText(input.description, 15000) || cleanText(input.description, 15000).length < 20) {
    errors.push("Biography is required (minimum 20 characters).");
  }
  if (!cleanText(fv.area_of_excellence, 240)) {
    errors.push("Area of Excellence is required.");
  }

  // Mandatory Section 7 — Parent / Guardian Consent
  if (!cleanText(fv.guardian_name, 160)) {
    errors.push("Parent / Guardian Name is required.");
  }
  const rel = cleanText(fv.guardian_relationship, 60);
  if (!rel) {
    errors.push("Parent / Guardian Relationship is required.");
  } else if (rel === "Other" && !cleanText(fv.guardian_relationship_other, 100)) {
    errors.push("Specify Relationship is mandatory when Relationship is Other.");
  }
  if (!cleanText(fv.guardian_email, 180)) {
    errors.push("Parent / Guardian Email Address is required.");
  }
  if (!cleanText(fv.guardian_mobile, 24)) {
    errors.push("Parent / Guardian Mobile Number is required.");
  }
  if (!toBoolean(fv.guardian_profile_consent)) {
    errors.push("Profile Publication Consent is required before submission.");
  }
  if (!toBoolean(fv.guardian_image_consent)) {
    errors.push("Image Publication Consent is required before submission.");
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

export interface WkaPublicViewData {
  popularName: string;
  talentCategoryDisplay: string;
  isUnapprovedCustomCategory: boolean;
  birthYear: string;
  shortIntro: string;
  biography: string;
  areaOfExcellence: string;
  keySkills: string[];
  talentJourney: string;
  futureAspirations: string;
  achievements: WkaAchievementEntry[];
  talentShowcase: WkaTalentShowcaseEntry[];
  mediaPublications: MediaPublicationEntry[];
}

export interface WkaPrivateGuardianData {
  guardianName: string;
  relationship: string;
  relationshipOther: string;
  guardianEmail: string;
  guardianMobile: string;
  profileConsent: boolean;
  imageConsent: boolean;
}

/**
 * Public extractor NEVER includes private guardian fields or unapproved custom categories.
 */
export function extractWkaPublicViewData(
  profile: Profile,
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>,
  options?: { includeUnapprovedCustomCategory?: boolean }
): WkaPublicViewData {
  const byKey = new Map<string, ProfileFieldValue>();
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (!key) continue;
    // Hard safeguard: never consume guardian_private keys in public extractor
    if (key.startsWith("guardian_")) continue;
    byKey.set(key, fv);
  }

  const getText = (key: string): string => {
    const row = byKey.get(key);
    return typeof row?.value_text === "string" ? row.value_text.trim() : "";
  };

  const rawCategory = getText("talent_category");
  const approvedCustomCategory = getText("approved_custom_category");
  const pendingCustomCategory = getText("custom_category");

  let talentCategoryDisplay = rawCategory;
  let isUnapprovedCustomCategory = false;

  if (rawCategory === "Other") {
    if (approvedCustomCategory) {
      talentCategoryDisplay = approvedCustomCategory;
    } else if (options?.includeUnapprovedCustomCategory && pendingCustomCategory) {
      talentCategoryDisplay = `${pendingCustomCategory} (Pending Admin Approval)`;
      isUnapprovedCustomCategory = true;
    } else {
      talentCategoryDisplay = "Wonder Kid & Young Achiever";
      isUnapprovedCustomCategory = true;
    }
  }

  const keySkillsRow = byKey.get("key_skills");
  const keySkills = normalizeTagList(keySkillsRow?.value_json ?? keySkillsRow?.value_text, 25);
  const achievementsRes = sanitizeWkaAchievements(byKey.get("achievements_recognition")?.value_json);
  const showcaseRes = sanitizeWkaTalentShowcase(byKey.get("talent_showcase")?.value_json);
  const mediaRes = sanitizeMediaPublications(byKey.get("media_publications")?.value_json);

  return {
    popularName: getText("popular_name"),
    talentCategoryDisplay: talentCategoryDisplay || "Wonder Kid & Young Achiever",
    isUnapprovedCustomCategory,
    birthYear: getText("birth_year"),
    shortIntro: getText("short_intro") || profile.overview,
    biography: profile.description,
    areaOfExcellence: getText("area_of_excellence"),
    keySkills,
    talentJourney: getText("talent_journey"),
    futureAspirations: getText("future_aspirations"),
    achievements: achievementsRes.items,
    talentShowcase: showcaseRes.items,
    mediaPublications: mediaRes.items,
  };
}

/**
 * Private extractor restricted strictly to owner workspace & admin moderation view.
 */
export function extractWkaPrivateGuardianData(
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>
): WkaPrivateGuardianData {
  const byKey = new Map<string, ProfileFieldValue>();
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (key) byKey.set(key, fv);
  }
  const getText = (key: string): string => {
    const row = byKey.get(key);
    return typeof row?.value_text === "string" ? row.value_text.trim() : "";
  };

  return {
    guardianName: getText("guardian_name"),
    relationship: getText("guardian_relationship"),
    relationshipOther: getText("guardian_relationship_other"),
    guardianEmail: getText("guardian_email"),
    guardianMobile: getText("guardian_mobile"),
    profileConsent: toBoolean(getText("guardian_profile_consent")),
    imageConsent: toBoolean(getText("guardian_image_consent")),
  };
}
