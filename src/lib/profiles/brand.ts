import { sanitizeExternalUrl } from "@/lib/utils";
import type {
  BrandAwardEntry,
  BrandCertificationEntry,
  BrandCsrInitiativeEntry,
  BrandLocationEntry,
  BrandMarketPresence,
  BrandMilestoneEntry,
  BrandOwnershipType,
  BrandPartnershipEntry,
  BrandPersonEntry,
  BrandProductEntry,
  BrandServiceEntry,
  CategoryField,
  Profile,
  ProfileFieldValue,
} from "@/types/database";

export const BRAND_CATEGORIES = [
  "Food & Beverage",
  "Fashion & Apparel",
  "Personal Care & Wellness",
  "Consumer Electronics",
  "Home & Lifestyle",
  "D2C & Retail",
  "Media & Publishing",
  "Mobility & Automotive",
  "B2B SaaS Brand",
  "Other",
] as const;

export const BRAND_OWNERSHIP_TYPES: readonly BrandOwnershipType[] = [
  "Private Limited",
  "Public Limited",
  "Partnership",
  "LLP",
  "Sole Proprietorship",
  "Family Owned",
  "Government Owned",
  "Non-Profit",
  "Other",
] as const;

export const BRAND_MARKET_PRESENCE_OPTIONS: readonly BrandMarketPresence[] = [
  "Local",
  "Regional",
  "National",
  "International",
  "Global",
] as const;

export const BRAND_DISTRIBUTION_CHANNELS = [
  "Retail Stores",
  "Online Store",
  "E-commerce Platforms",
  "Authorized Dealers",
  "Distributors",
  "Franchise Outlets",
  "Direct Sales",
  "Other",
] as const;

const MIN_YEAR = 1800;
const MAX_YEAR = new Date().getUTCFullYear() + 1;

function cleanText(raw: unknown, maxLen = 500): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, maxLen);
}

function sanitizeStrictHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  return sanitizeExternalUrl(trimmed);
}

function parseJsonArrayInput(raw: unknown): { ok: boolean; list: unknown[] } {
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

function toBoolean(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    return raw.trim().toLowerCase() === "true" || raw.trim().toLowerCase() === "yes";
  }
  return false;
}

function normalizeYear(raw: unknown, label: string): { year: string; error?: string } {
  const s = raw !== undefined && raw !== null ? String(raw).trim().slice(0, 10) : "";
  if (!s) return { year: "" };
  const y = Number(s);
  if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) {
    return { year: "", error: `${label} must be a valid year (${MIN_YEAR}–${MAX_YEAR}).` };
  }
  return { year: String(y) };
}

export function normalizeBrandTagList(raw: unknown, maxItems = 25): string[] {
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
    const clean = item.trim().slice(0, 140);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(clean);
    if (deduped.length >= maxItems) break;
  }
  return deduped;
}

export function sanitizeBrandPersonList(
  raw: unknown,
  label = "Entry"
): { items: BrandPersonEntry[]; error?: string } {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: `${label} data is invalid.` };
  if (parsed.list.length > 25) return { items: [], error: `Maximum 25 ${label.toLowerCase()} entries are allowed.` };

  const items: BrandPersonEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 140);
    const role = cleanText((row as { role?: unknown }).role, 140);
    if (!name && !role) continue;
    if (!name) return { items: [], error: `${label} #${i + 1}: Person Name is required.` };
    items.push({ name, role });
  }
  return { items };
}

export function sanitizeBrandProducts(raw: unknown): {
  items: BrandProductEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Products data is invalid." };
  if (parsed.list.length > 40) return { items: [], error: "Maximum 40 product entries are allowed." };

  const items: BrandProductEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 160);
    const description = cleanText((row as { description?: unknown }).description, 600);
    const category = cleanText((row as { category?: unknown }).category, 120);
    if (!name && !description && !category) continue;
    if (!name) return { items: [], error: `Product #${i + 1}: Product Name is required.` };
    items.push({ name, description, category });
  }
  return { items };
}

export function sanitizeBrandServices(raw: unknown): {
  items: BrandServiceEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Services data is invalid." };
  if (parsed.list.length > 40) return { items: [], error: "Maximum 40 service entries are allowed." };

  const items: BrandServiceEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 160);
    const description = cleanText((row as { description?: unknown }).description, 600);
    if (!name && !description) continue;
    if (!name) return { items: [], error: `Service #${i + 1}: Service Name is required.` };
    items.push({ name, description });
  }
  return { items };
}

export function sanitizeBrandLocations(raw: unknown): {
  items: BrandLocationEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Operational Locations data is invalid." };
  if (parsed.list.length > 40) return { items: [], error: "Maximum 40 operational locations are allowed." };

  const items: BrandLocationEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const city = cleanText((row as { city?: unknown }).city, 120);
    const state = cleanText((row as { state?: unknown }).state, 120);
    const country = cleanText((row as { country?: unknown }).country, 120);
    if (!city && !state && !country) continue;
    if (!city && !state && !country) continue;
    items.push({ city, state, country: country || "India" });
  }
  return { items };
}

export function sanitizeBrandAwards(raw: unknown): {
  items: BrandAwardEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Awards & Recognition data is invalid." };
  if (parsed.list.length > 30) return { items: [], error: "Maximum 30 award entries are allowed." };

  const items: BrandAwardEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 180);
    const organization = cleanText((row as { organization?: unknown }).organization, 180);
    const yr = normalizeYear((row as { year?: unknown }).year, `Award #${i + 1} Year`);
    if (yr.error) return { items: [], error: yr.error };
    if (!name && !organization && !yr.year) continue;
    if (!name) return { items: [], error: `Award #${i + 1}: Award Name is required.` };
    items.push({ name, organization, year: yr.year });
  }
  return { items };
}

export function sanitizeBrandCertifications(raw: unknown): {
  items: BrandCertificationEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Certifications data is invalid." };
  if (parsed.list.length > 30) return { items: [], error: "Maximum 30 certification entries are allowed." };

  const items: BrandCertificationEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 180);
    const authority = cleanText((row as { authority?: unknown }).authority, 180);
    const yr = normalizeYear((row as { year?: unknown }).year, `Certification #${i + 1} Year`);
    if (yr.error) return { items: [], error: yr.error };
    if (!name && !authority && !yr.year) continue;
    if (!name) return { items: [], error: `Certification #${i + 1}: Certification Name is required.` };
    items.push({ name, authority, year: yr.year });
  }
  return { items };
}

export function sanitizeBrandMilestones(raw: unknown): {
  items: BrandMilestoneEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Brand Milestones data is invalid." };
  if (parsed.list.length > 30) return { items: [], error: "Maximum 30 milestone entries are allowed." };

  const items: BrandMilestoneEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const title = cleanText((row as { title?: unknown }).title, 180);
    const description = cleanText((row as { description?: unknown }).description, 600);
    const yr = normalizeYear((row as { year?: unknown }).year, `Milestone #${i + 1} Year`);
    if (yr.error) return { items: [], error: yr.error };
    if (!title && !description && !yr.year) continue;
    if (!title) return { items: [], error: `Milestone #${i + 1}: Milestone Title is required.` };
    items.push({ title, description, year: yr.year });
  }
  return { items };
}

export function sanitizeBrandPartnerships(raw: unknown): {
  items: BrandPartnershipEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "Strategic Partnerships data is invalid." };
  if (parsed.list.length > 25) return { items: [], error: "Maximum 25 partnership entries are allowed." };

  const items: BrandPartnershipEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 160);
    const description = cleanText((row as { description?: unknown }).description, 600);
    const rawSite = cleanText((row as { website?: unknown }).website, 500);
    if (!name && !description && !rawSite) continue;
    if (!name) return { items: [], error: `Partnership #${i + 1}: Partner Name is required.` };
    let website = "";
    if (rawSite) {
      const safe = sanitizeStrictHttpUrl(rawSite);
      if (!safe) {
        return {
          items: [],
          error: `Partnership "${name}": Website must be a valid http(s) URL.`,
        };
      }
      website = safe;
    }
    items.push({ name, description, website });
  }
  return { items };
}

export function sanitizeBrandCsrInitiatives(raw: unknown): {
  items: BrandCsrInitiativeEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) return { items: [], error: "CSR / Social Initiatives data is invalid." };
  if (parsed.list.length > 20) return { items: [], error: "Maximum 20 CSR initiative entries are allowed." };

  const items: BrandCsrInitiativeEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const name = cleanText((row as { name?: unknown }).name, 160);
    const description = cleanText((row as { description?: unknown }).description, 600);
    const rawLink = cleanText((row as { link?: unknown }).link, 500);
    if (!name && !description && !rawLink) continue;
    if (!name) return { items: [], error: `CSR Initiative #${i + 1}: Initiative Name is required.` };
    let link = "";
    if (rawLink) {
      const safe = sanitizeStrictHttpUrl(rawLink);
      if (!safe) {
        return {
          items: [],
          error: `CSR Initiative "${name}": Official link must be a valid http(s) URL.`,
        };
      }
      link = safe;
    }
    items.push({ name, description, link });
  }
  return { items };
}

export function sanitizeBrandReferenceLinks(raw: unknown): {
  links: string[];
  error?: string;
} {
  const tags = normalizeBrandTagList(raw, 15);
  const links: string[] = [];
  for (const item of tags) {
    const safe = sanitizeStrictHttpUrl(item);
    if (!safe) {
      return {
        links: [],
        error: `Official source reference "${item}" must be a valid http(s) URL.`,
      };
    }
    links.push(safe);
  }
  return { links };
}

export function normalizeBrandFieldValues(
  rawFields: Record<string, unknown> | undefined | null
): { fieldValues: Record<string, unknown>; error?: string } {
  const src = rawFields ?? {};

  const foundersRes = sanitizeBrandPersonList(src.founders_list, "Founder");
  if (foundersRes.error) return { fieldValues: {}, error: foundersRes.error };

  const leadershipRes = sanitizeBrandPersonList(src.leadership_list, "Leadership");
  if (leadershipRes.error) return { fieldValues: {}, error: leadershipRes.error };

  const productsRes = sanitizeBrandProducts(src.products_list);
  if (productsRes.error) return { fieldValues: {}, error: productsRes.error };

  const servicesRes = sanitizeBrandServices(src.services_list);
  if (servicesRes.error) return { fieldValues: {}, error: servicesRes.error };

  const locationsRes = sanitizeBrandLocations(src.operational_locations);
  if (locationsRes.error) return { fieldValues: {}, error: locationsRes.error };

  const awardsRes = sanitizeBrandAwards(src.awards_recognition);
  if (awardsRes.error) return { fieldValues: {}, error: awardsRes.error };

  const certsRes = sanitizeBrandCertifications(src.brand_certifications);
  if (certsRes.error) return { fieldValues: {}, error: certsRes.error };

  const milestonesRes = sanitizeBrandMilestones(src.brand_milestones);
  if (milestonesRes.error) return { fieldValues: {}, error: milestonesRes.error };

  const partnersRes = sanitizeBrandPartnerships(src.strategic_partnerships);
  if (partnersRes.error) return { fieldValues: {}, error: partnersRes.error };

  const csrRes = sanitizeBrandCsrInitiatives(src.csr_initiatives);
  if (csrRes.error) return { fieldValues: {}, error: csrRes.error };

  const refsRes = sanitizeBrandReferenceLinks(src.official_references);
  if (refsRes.error) return { fieldValues: {}, error: refsRes.error };

  const ownershipRaw = cleanText(src.ownership_type, 80);
  if (
    ownershipRaw &&
    !BRAND_OWNERSHIP_TYPES.includes(ownershipRaw as BrandOwnershipType)
  ) {
    return { fieldValues: {}, error: "Invalid Ownership Type selection." };
  }

  const presenceRaw = cleanText(src.market_presence, 60);
  if (
    presenceRaw &&
    !BRAND_MARKET_PRESENCE_OPTIONS.includes(presenceRaw as BrandMarketPresence)
  ) {
    return { fieldValues: {}, error: "Invalid Market Presence selection." };
  }

  const rawCanonical = cleanText(src.canonical_url, 500);
  const safeCanonical = rawCanonical ? sanitizeStrictHttpUrl(rawCanonical) : "";
  if (rawCanonical && !safeCanonical) {
    return { fieldValues: {}, error: "Canonical URL must be a valid http(s) URL." };
  }

  const rawOgImage = cleanText(src.og_image_url, 500);
  const safeOgImage = rawOgImage ? sanitizeStrictHttpUrl(rawOgImage) : "";
  if (rawOgImage && !safeOgImage) {
    return { fieldValues: {}, error: "Open Graph Image URL must be a valid http(s) URL." };
  }

  const rawFranchiseLink = cleanText(src.franchise_inquiry_link, 500);
  let safeFranchiseContact = rawFranchiseLink;
  if (rawFranchiseLink) {
    if (rawFranchiseLink.includes("@") && !rawFranchiseLink.includes("://")) {
      // Allow plain contact email cleanly
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawFranchiseLink)) {
        return { fieldValues: {}, error: "Franchise/Dealership contact email is invalid." };
      }
    } else if (/^https?:\/\//i.test(rawFranchiseLink) || rawFranchiseLink.includes(":")) {
      const checked = sanitizeStrictHttpUrl(rawFranchiseLink);
      if (!checked) {
        return {
          fieldValues: {},
          error: "Franchise/Dealership enquiry URL must use a valid http(s) address.",
        };
      }
      safeFranchiseContact = checked;
    }
  }

  const channels = normalizeBrandTagList(src.distribution_channels, 20);
  const hasOtherChannel = channels.some((c) => c.toLowerCase() === "other");
  const seoKeywords = normalizeBrandTagList(src.seo_keywords, 20);

  let flagshipOfferings = cleanText(src.flagship_offerings, 3000);
  if (!flagshipOfferings && (productsRes.items.length > 0 || servicesRes.items.length > 0)) {
    const names = [
      ...productsRes.items.map((p) => p.name),
      ...servicesRes.items.map((s) => s.name),
    ];
    flagshipOfferings = names.slice(0, 12).join("\n");
  }

  const out: Record<string, unknown> = {
    parent_company: cleanText(src.parent_company, 180),
    legal_company_name: cleanText(src.legal_company_name, 200),
    ownership_type: ownershipRaw,
    brand_category: cleanText(src.brand_category, 120),
    flagship_offerings: flagshipOfferings,
    origin_story: cleanText(src.origin_story, 4000),
    brand_origin_city: cleanText(src.brand_origin_city, 120),
    brand_origin_state: cleanText(src.brand_origin_state, 120),
    brand_origin_country: cleanText(src.brand_origin_country, 120),
    founders_list: foundersRes.items,
    leadership_list: leadershipRes.items,
    products_list: productsRes.items,
    services_list: servicesRes.items,
    brand_usp: cleanText(src.brand_usp, 1500),
    target_audience: cleanText(src.target_audience, 300),
    customer_segment: cleanText(src.customer_segment, 240),
    industry_segment: cleanText(src.industry_segment, 240),
    market_presence: presenceRaw,
    distribution_channels: channels,
    distribution_channels_other: hasOtherChannel
      ? cleanText(src.distribution_channels_other, 200)
      : "",
    operational_locations: locationsRes.items,
    awards_recognition: awardsRes.items,
    brand_certifications: certsRes.items,
    brand_milestones: milestonesRes.items,
    strategic_partnerships: partnersRes.items,
    available_for_franchise: toBoolean(src.available_for_franchise),
    available_for_dealership: toBoolean(src.available_for_dealership),
    franchise_inquiry_link: safeFranchiseContact,
    csr_initiatives: csrRes.items,
    official_references: refsRes.links,
    seo_keywords: seoKeywords,
    canonical_url: safeCanonical || "",
    og_image_url: safeOgImage || "",
    ...(src.brand_declaration_accepted !== undefined
      ? { brand_declaration_accepted: toBoolean(src.brand_declaration_accepted) }
      : {}),
  };

  return { fieldValues: out };
}

export function validateBrandSubmission(params: {
  displayName: string;
  overview: string;
  city: string;
  state: string;
  fieldValues: Record<string, unknown>;
  requireDeclaration?: boolean;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];

  if (params.displayName.trim().length < 2) {
    errors.push("Brand Name is required (at least 2 characters).");
  }
  if (params.overview.trim().length < 15) {
    errors.push("Brand Overview is required (at least 15 characters).");
  }
  if (!params.city.trim()) {
    errors.push("Headquarters City is required.");
  }
  if (!params.state.trim()) {
    errors.push("Headquarters State is required.");
  }

  const normalized = normalizeBrandFieldValues(params.fieldValues);
  if (normalized.error) {
    errors.push(normalized.error);
  }

  const fv = normalized.fieldValues;
  if (!String(fv.brand_category ?? "").trim()) {
    errors.push("Industry / Consumer Segment is required.");
  }

  const hasOfferings =
    Boolean(String(fv.flagship_offerings ?? "").trim()) ||
    (Array.isArray(fv.products_list) && fv.products_list.length > 0) ||
    (Array.isArray(fv.services_list) && fv.services_list.length > 0);
  if (!hasOfferings) {
    errors.push("Add at least one Product, Service, or Flagship Offering before submission.");
  }
  if (params.requireDeclaration && !toBoolean(params.fieldValues.brand_declaration_accepted)) {
    errors.push(
      "Please accept the accuracy declaration and Terms & Conditions before submitting."
    );
  }

  return { ok: errors.length === 0, errors };
}

export function extractBrandViewData(
  profile: Pick<
    Profile,
    | "display_name"
    | "tagline"
    | "overview"
    | "city"
    | "state"
    | "country"
    | "website_url"
    | "seo_title"
    | "seo_description"
  >,
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>
) {
  const rawMap: Record<string, unknown> = {};
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (!key) continue;
    rawMap[key] = fv.value_json ?? fv.value_text ?? "";
  }

  const normalized = normalizeBrandFieldValues(rawMap).fieldValues;

  return {
    parentCompany: String(normalized.parent_company ?? ""),
    legalCompanyName: String(normalized.legal_company_name ?? ""),
    ownershipType: String(normalized.ownership_type ?? ""),
    brandCategory: String(normalized.brand_category ?? ""),
    flagshipOfferings: String(normalized.flagship_offerings ?? ""),
    originStory: String(normalized.origin_story ?? ""),
    originCity: String(normalized.brand_origin_city ?? ""),
    originState: String(normalized.brand_origin_state ?? ""),
    originCountry: String(normalized.brand_origin_country ?? ""),
    founders: (normalized.founders_list as BrandPersonEntry[]) ?? [],
    leadership: (normalized.leadership_list as BrandPersonEntry[]) ?? [],
    products: (normalized.products_list as BrandProductEntry[]) ?? [],
    services: (normalized.services_list as BrandServiceEntry[]) ?? [],
    brandUsp: String(normalized.brand_usp ?? ""),
    targetAudience: String(normalized.target_audience ?? ""),
    customerSegment: String(normalized.customer_segment ?? ""),
    industrySegment: String(normalized.industry_segment ?? ""),
    marketPresence: String(normalized.market_presence ?? ""),
    distributionChannels: (normalized.distribution_channels as string[]) ?? [],
    distributionChannelsOther: String(normalized.distribution_channels_other ?? ""),
    operationalLocations: (normalized.operational_locations as BrandLocationEntry[]) ?? [],
    awards: (normalized.awards_recognition as BrandAwardEntry[]) ?? [],
    certifications: (normalized.brand_certifications as BrandCertificationEntry[]) ?? [],
    milestones: (normalized.brand_milestones as BrandMilestoneEntry[]) ?? [],
    partnerships: (normalized.strategic_partnerships as BrandPartnershipEntry[]) ?? [],
    availableForFranchise: Boolean(normalized.available_for_franchise),
    availableForDealership: Boolean(normalized.available_for_dealership),
    franchiseInquiryLink: String(normalized.franchise_inquiry_link ?? ""),
    csrInitiatives: (normalized.csr_initiatives as BrandCsrInitiativeEntry[]) ?? [],
    officialReferences: (normalized.official_references as string[]) ?? [],
    seoKeywords: (normalized.seo_keywords as string[]) ?? [],
    canonicalUrl: String(normalized.canonical_url ?? ""),
    ogImageUrl: String(normalized.og_image_url ?? ""),
    defaultSeoTitle:
      profile.seo_title ||
      `${profile.display_name}${normalized.brand_category ? ` — ${normalized.brand_category}` : ""} | BizNexpedia`,
    defaultSeoDescription:
      profile.seo_description ||
      profile.tagline ||
      profile.overview.slice(0, 155),
  };
}
