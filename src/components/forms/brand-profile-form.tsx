"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Globe,
  Handshake,
  History,
  ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { PHONE_COUNTRY_CODES, formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import {
  SUPPORTED_COUNTRIES,
  getIndiaCitySeedOptions,
  getIndiaDistrictsForState,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import {
  BRAND_CATEGORIES,
  BRAND_DISTRIBUTION_CHANNELS,
  BRAND_MARKET_PRESENCE_OPTIONS,
  BRAND_OWNERSHIP_TYPES,
  normalizeBrandFieldValues,
  validateBrandSubmission,
} from "@/lib/profiles/brand";
import { validateAndNormalizeBrandRegistrations } from "@/lib/profiles/brand-registrations";
import {
  BrandSection8Registrations,
  buildInitialSection8State,
  buildRegistrationsSyncPayload,
  type Section8AdditionalEntryState,
  type Section8MainSlotState,
} from "@/components/forms/brand-section-8-registrations";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { validateRawProfileImageFile } from "@/lib/media/image-crop";
import { CoverBannerInstructions } from "@/components/forms/cover-banner-hint";
import { ProfileImageCropModal } from "@/components/shared/profile-image-crop-modal";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EditorialStatusBadge, VerificationStatusBadge } from "@/components/shared/status-badges";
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
  BrandRegistrationRecord,
  BrandServiceEntry,
  Category,
  CorrectionNote,
  Profile,
  ProfileEditRequestRecord,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

interface BrandProfileFormProps {
  categories: Category[];
  brandCategoryId: string;
  enhancementFieldsInDb: boolean;
  onSelectCategoryId: (categoryId: string) => void;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  initialSections?: ProfileSection[];
  initialMedia?: ProfileMedia[];
  initialBrandRegistrations?: BrandRegistrationRecord[];
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
  lastVerifiedDate?: string | null;
}

const SECTION_LINKS = [
  { id: "brand-sec-1", label: "1. Core Identity" },
  { id: "brand-sec-2", label: "2. Ownership & Leadership" },
  { id: "brand-sec-3", label: "3. Products & Market" },
  { id: "brand-sec-4", label: "4. Authority & CSR" },
  { id: "brand-sec-5", label: "5. HQ & Public Contact" },
  { id: "brand-sec-6", label: "6. Media & Gallery" },
  { id: "brand-sec-7", label: "7. Verification & SEO" },
  { id: "brand-sec-8", label: "8. Registrations" },
] as const;

async function parseApiResponse(res: Response) {
  const rawText = await res.text();
  let parsed: {
    error?: string;
    issues?: { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] } | string[];
    [key: string]: unknown;
  } = {};

  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { error: `Server returned non-JSON response (HTTP ${res.status}).` };
    }
  }

  if (res.ok) {
    return { ok: true as const, data: parsed, message: "" };
  }

  const errorText = parsed.error || `Request failed (HTTP ${res.status})`;
  if (Array.isArray(parsed.issues) && parsed.issues.length > 0) {
    return { ok: false as const, message: String(parsed.issues[0]), data: parsed };
  }
  const issues = parsed.issues as
    | { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] }
    | undefined;
  if (issues?.fieldErrors) {
    const firstFieldEntry = Object.entries(issues.fieldErrors).find(
      ([, msgs]) => Array.isArray(msgs) && msgs.length > 0
    );
    if (firstFieldEntry?.[1]?.[0]) {
      return {
        ok: false as const,
        message: `${errorText}: ${firstFieldEntry[0]} — ${firstFieldEntry[1][0]}`,
        data: parsed,
      };
    }
  }
  return { ok: false as const, message: errorText, data: parsed };
}

function validateImageFile(file: File): string | null {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) {
    return "Unsupported image format. Upload JPG, PNG, or WebP images only.";
  }
  if (file.size > 5 * 1024 * 1024) {
    return "Image exceeds the 5 MB upload limit.";
  }
  return null;
}

export function BrandProfileForm({
  categories,
  brandCategoryId,
  enhancementFieldsInDb,
  onSelectCategoryId,
  initialProfile,
  initialFieldValues = {},
  initialSections = [],
  initialMedia = [],
  initialBrandRegistrations = [],
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory: _editRequestHistory = [],
  lastVerifiedDate = null,
}: BrandProfileFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);

  const initialNormalized = useMemo(
    () => normalizeBrandFieldValues(initialFieldValues).fieldValues,
    [initialFieldValues]
  );

  const initialSection8 = useMemo(
    () => buildInitialSection8State(initialBrandRegistrations),
    [initialBrandRegistrations]
  );

  const [profileId, setProfileId] = useState(initialProfile?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [savingRegistrations, setSavingRegistrations] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPurpose, setUploadingPurpose] = useState<string | null>(null);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaSuccess, setMediaSuccess] = useState<string | null>(null);
  const [logoPreviewBroken, setLogoPreviewBroken] = useState(false);

  const [regMainSlots, setRegMainSlots] = useState<Section8MainSlotState[]>(
    initialSection8.mainSlots
  );
  const [regAdditionalEntries, setRegAdditionalEntries] = useState<Section8AdditionalEntryState[]>(
    initialSection8.additionalEntries
  );
  const [regFieldErrors, setRegFieldErrors] = useState<Record<string, string>>({});
  const [regSectionError, setRegSectionError] = useState<string | null>(null);
  const [regSectionSuccess, setRegSectionSuccess] = useState<string | null>(null);

  // Plan quota info for gallery / contact visibility awareness
  const [planEntitlement, setPlanEntitlement] = useState<{
    planLabel: string;
    isPremiumActive: boolean;
    maxGalleryImages: number;
    upgradePricePaise: number;
  } | null>(null);

  useEffect(() => {
    fetch("/api/account/entitlements", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.entitlement) {
          setPlanEntitlement({
            planLabel: data.entitlement.planLabel || "Business Free",
            isPremiumActive: Boolean(data.entitlement.isPremiumActive),
            maxGalleryImages: Number(data.entitlement.maxGalleryImages ?? 0),
            upgradePricePaise: Number(data.entitlement.upgradePricePaise ?? 49900),
          });
        }
      })
      .catch(() => null);
  }, []);

  // Section 1: Core Brand Identity
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [brandCategory, setBrandCategory] = useState(
    String(initialNormalized.brand_category ?? initialProfile?.primary_industry_or_role ?? "")
  );
  const [tagline, setTagline] = useState(initialProfile?.tagline ?? "");
  const [establishedYear, setEstablishedYear] = useState(
    initialProfile?.established_year ? String(initialProfile.established_year) : ""
  );
  const [overview, setOverview] = useState(initialProfile?.overview ?? "");
  const [originStory, setOriginStory] = useState(String(initialNormalized.origin_story ?? ""));
  const [brandOriginCity, setBrandOriginCity] = useState(
    String(initialNormalized.brand_origin_city ?? "")
  );
  const [brandOriginState, setBrandOriginState] = useState(
    String(initialNormalized.brand_origin_state ?? "")
  );
  const [brandOriginCountry, setBrandOriginCountry] = useState(
    String(initialNormalized.brand_origin_country ?? "") || "India"
  );

  // Section 2: Ownership & Leadership
  const [legalCompanyName, setLegalCompanyName] = useState(
    String(initialNormalized.legal_company_name ?? "")
  );
  const [parentCompany, setParentCompany] = useState(
    String(initialNormalized.parent_company ?? "")
  );
  const [ownershipType, setOwnershipType] = useState<BrandOwnershipType | "">(
    (initialNormalized.ownership_type as BrandOwnershipType | "") || ""
  );
  const [foundersList, setFoundersList] = useState<BrandPersonEntry[]>(
    Array.isArray(initialNormalized.founders_list)
      ? (initialNormalized.founders_list as BrandPersonEntry[])
      : []
  );
  const [editingFounderIdx, setEditingFounderIdx] = useState<number | null>(null);
  const [leadershipList, setLeadershipList] = useState<BrandPersonEntry[]>(
    Array.isArray(initialNormalized.leadership_list)
      ? (initialNormalized.leadership_list as BrandPersonEntry[])
      : []
  );
  const [editingLeaderIdx, setEditingLeaderIdx] = useState<number | null>(null);

  // Section 3: Products, Services & Market Presence
  const [productsList, setProductsList] = useState<BrandProductEntry[]>(
    Array.isArray(initialNormalized.products_list)
      ? (initialNormalized.products_list as BrandProductEntry[])
      : []
  );
  const [editingProductIdx, setEditingProductIdx] = useState<number | null>(null);
  const [servicesList, setServicesList] = useState<BrandServiceEntry[]>(
    Array.isArray(initialNormalized.services_list)
      ? (initialNormalized.services_list as BrandServiceEntry[])
      : []
  );
  const [editingServiceIdx, setEditingServiceIdx] = useState<number | null>(null);
  const [flagshipOfferings, setFlagshipOfferings] = useState(
    String(initialNormalized.flagship_offerings ?? "")
  );
  const [brandUsp, setBrandUsp] = useState(String(initialNormalized.brand_usp ?? ""));
  const [targetAudience, setTargetAudience] = useState(
    String(initialNormalized.target_audience ?? "")
  );
  const [customerSegment, setCustomerSegment] = useState(
    String(initialNormalized.customer_segment ?? "")
  );
  const [industrySegment, setIndustrySegment] = useState(
    String(initialNormalized.industry_segment ?? "")
  );
  const [marketPresence, setMarketPresence] = useState<BrandMarketPresence | "">(
    (initialNormalized.market_presence as BrandMarketPresence | "") || ""
  );
  const [distributionChannels, setDistributionChannels] = useState<string[]>(
    Array.isArray(initialNormalized.distribution_channels)
      ? (initialNormalized.distribution_channels as string[])
      : []
  );
  const [distributionChannelsOther, setDistributionChannelsOther] = useState(
    String(initialNormalized.distribution_channels_other ?? "")
  );
  const [operationalLocations, setOperationalLocations] = useState<BrandLocationEntry[]>(
    Array.isArray(initialNormalized.operational_locations)
      ? (initialNormalized.operational_locations as BrandLocationEntry[])
      : []
  );
  const [editingOpLocIdx, setEditingOpLocIdx] = useState<number | null>(null);

  // Section 4: Brand Authority & Recognition + Network/CSR
  const [awardsRecognition, setAwardsRecognition] = useState<BrandAwardEntry[]>(
    Array.isArray(initialNormalized.awards_recognition)
      ? (initialNormalized.awards_recognition as BrandAwardEntry[])
      : []
  );
  const [editingAwardIdx, setEditingAwardIdx] = useState<number | null>(null);
  const [brandCertifications, setBrandCertifications] = useState<BrandCertificationEntry[]>(
    Array.isArray(initialNormalized.brand_certifications)
      ? (initialNormalized.brand_certifications as BrandCertificationEntry[])
      : []
  );
  const [editingCertIdx, setEditingCertIdx] = useState<number | null>(null);
  const [brandMilestones, setBrandMilestones] = useState<BrandMilestoneEntry[]>(
    Array.isArray(initialNormalized.brand_milestones)
      ? (initialNormalized.brand_milestones as BrandMilestoneEntry[])
      : []
  );
  const [editingMilestoneIdx, setEditingMilestoneIdx] = useState<number | null>(null);
  const [strategicPartnerships, setStrategicPartnerships] = useState<BrandPartnershipEntry[]>(
    Array.isArray(initialNormalized.strategic_partnerships)
      ? (initialNormalized.strategic_partnerships as BrandPartnershipEntry[])
      : []
  );
  const [editingPartnerIdx, setEditingPartnerIdx] = useState<number | null>(null);
  const [availableForFranchise, setAvailableForFranchise] = useState<boolean>(
    Boolean(initialNormalized.available_for_franchise)
  );
  const [availableForDealership, setAvailableForDealership] = useState<boolean>(
    Boolean(initialNormalized.available_for_dealership)
  );
  const [franchiseInquiryLink, setFranchiseInquiryLink] = useState(
    String(initialNormalized.franchise_inquiry_link ?? "")
  );
  const [csrInitiatives, setCsrInitiatives] = useState<BrandCsrInitiativeEntry[]>(
    Array.isArray(initialNormalized.csr_initiatives)
      ? (initialNormalized.csr_initiatives as BrandCsrInitiativeEntry[])
      : []
  );
  const [editingCsrIdx, setEditingCsrIdx] = useState<number | null>(null);

  // Section 5: Headquarters Location & Public Contact (single canonical section)
  const [addressLine1, setAddressLine1] = useState(initialProfile?.address_line1 ?? "");
  const [addressLine2, setAddressLine2] = useState(initialProfile?.address_line2 ?? "");
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [district, setDistrict] = useState(initialProfile?.district ?? "");
  const [state, setState] = useState(initialProfile?.state ?? "");
  const [pinCode, setPinCode] = useState(initialProfile?.pin_code ?? "");
  const [country, setCountry] = useState(initialProfile?.country ?? "India");
  const [publicEmail, setPublicEmail] = useState(initialProfile?.public_email ?? "");
  const [publicPhoneCountryCode, setPublicPhoneCountryCode] = useState(
    initialProfile?.public_phone_country_code ?? "+91"
  );
  const [publicPhone, setPublicPhone] = useState(initialProfile?.public_phone ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialProfile?.website_url ?? "");
  const [linkedin, setLinkedin] = useState(initialProfile?.social_links?.linkedin ?? "");
  const [instagram, setInstagram] = useState(initialProfile?.social_links?.instagram ?? "");
  const [facebook, setFacebook] = useState(initialProfile?.social_links?.facebook ?? "");
  const [youtube, setYoutube] = useState(initialProfile?.social_links?.youtube ?? "");
  const [whatsapp, setWhatsapp] = useState(initialProfile?.social_links?.whatsapp ?? "");
  const [xHandle, setXHandle] = useState(initialProfile?.social_links?.x ?? "");
  const [googleMaps, setGoogleMaps] = useState(initialProfile?.social_links?.google_maps ?? "");

  // Section 6: Media & Brand Gallery
  const [logoUrl, setLogoUrl] = useState(initialProfile?.logo_url ?? "");
  const [coverUrl, setCoverUrl] = useState(initialProfile?.cover_url ?? "");
  const [galleryMedia, setGalleryMedia] = useState<ProfileMedia[]>(
    initialMedia.filter((m) => m.media_type === "gallery")
  );
  const [pendingLogo, setPendingLogo] = useState<{ file: File; previewUrl: string } | null>(null);
  const [pendingCover, setPendingCover] = useState<{ file: File; previewUrl: string } | null>(null);
  const [pendingGallery, setPendingGallery] = useState<
    Array<{ localId: string; file: File; previewUrl: string }>
  >([]);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Section 7: Official Sources, Custom Sections, SEO & Declaration
  const [officialReferences, setOfficialReferences] = useState<string[]>(
    Array.isArray(initialNormalized.official_references)
      ? (initialNormalized.official_references as string[])
      : []
  );
  const [refDraft, setRefDraft] = useState("");
  const [editingRefIdx, setEditingRefIdx] = useState<number | null>(null);
  const [refEditValue, setRefEditValue] = useState("");

  const [description, setDescription] = useState(initialProfile?.description ?? "");
  const [sections, setSections] = useState<
    Array<{ id?: string; section_type: string; title: string; content: string; is_visible: boolean }>
  >(
    initialSections.length > 0
      ? initialSections.map((s) => ({
          id: s.id,
          section_type: s.section_type,
          title: s.title,
          content: s.content,
          is_visible: s.is_visible,
        }))
      : []
  );
  const [seoTitle, setSeoTitle] = useState(initialProfile?.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(initialProfile?.seo_description ?? "");
  const [seoKeywords, setSeoKeywords] = useState(
    Array.isArray(initialNormalized.seo_keywords)
      ? (initialNormalized.seo_keywords as string[]).join(", ")
      : String(initialNormalized.seo_keywords ?? "")
  );
  const [canonicalUrl, setCanonicalUrl] = useState(String(initialNormalized.canonical_url ?? ""));
  const [ogImageUrl, setOgImageUrl] = useState(String(initialNormalized.og_image_url ?? ""));
  const [brandDeclarationAccepted, setBrandDeclarationAccepted] = useState<boolean>(
    Boolean(initialNormalized.brand_declaration_accepted)
  );

  // Cleanup staged object URLs
  const pendingUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    const urls: string[] = [];
    if (pendingLogo?.previewUrl) urls.push(pendingLogo.previewUrl);
    if (pendingCover?.previewUrl) urls.push(pendingCover.previewUrl);
    for (const g of pendingGallery) urls.push(g.previewUrl);
    pendingUrlsRef.current = urls;
  }, [pendingLogo, pendingCover, pendingGallery]);

  useEffect(() => {
    return () => {
      for (const u of pendingUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  // HQ Location autocomplete (India)
  const [fetchedCityOptions, setFetchedCityOptions] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);

  const isIndiaLocation = isIndiaCountry(country);
  const stateOptions = useMemo(
    () => (isIndiaLocation ? getIndiaStatesAndUts().map((s) => s.name) : []),
    [isIndiaLocation]
  );
  const districtOptions = useMemo(
    () => (isIndiaLocation ? getIndiaDistrictsForState(state).map((d) => d.name) : []),
    [isIndiaLocation, state]
  );

  useEffect(() => {
    if (!isIndiaLocation) {
      setFetchedCityOptions([]);
      return;
    }
    let cancelled = false;
    setCitiesLoading(true);
    const params = new URLSearchParams({
      type: "cities",
      state: state.trim(),
      district: district.trim(),
      limit: "250",
    });
    fetch(`/api/locations?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: string[] }) => {
        if (!cancelled) setFetchedCityOptions(Array.isArray(data.items) ? data.items : []);
      })
      .catch(() => {
        if (!cancelled) setFetchedCityOptions([]);
      })
      .finally(() => {
        if (!cancelled) setCitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, district, isIndiaLocation, state]);

  const citySuggestions = useMemo(() => {
    if (!isIndiaLocation) return [];
    const seeds = getIndiaCitySeedOptions(state, district);
    return Array.from(new Set([...seeds, ...fetchedCityOptions]));
  }, [district, fetchedCityOptions, isIndiaLocation, state]);

  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const isStagedEdit = Boolean(editStatus?.isStagedEdit);
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);

  const knownLegacyExtraChannels = useMemo(
    () =>
      distributionChannels.filter(
        (ch) => !BRAND_DISTRIBUTION_CHANNELS.includes(ch as (typeof BRAND_DISTRIBUTION_CHANNELS)[number])
      ),
    [distributionChannels]
  );

  function toggleDistributionChannel(ch: string) {
    setDistributionChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  }

  function autoGenerateSeo() {
    const cleanName = displayName.trim() || "Brand Profile";
    const cleanCat = brandCategory.trim() || industrySegment.trim() || "Brand";
    const loc = [city.trim() || brandOriginCity.trim(), state.trim() || brandOriginState.trim()]
      .filter(Boolean)
      .join(", ");
    setSeoTitle(`${cleanName} — ${cleanCat}${loc ? ` | ${loc}` : ""} | BizNexpedia`);
    setSeoDescription(
      tagline.trim() ||
        overview.trim().slice(0, 155) ||
        `${cleanName} (${cleanCat}) verified brand encyclopedia entry on BizNexpedia.`
    );
    const kws = Array.from(
      new Set(
        [cleanName, cleanCat, industrySegment.trim(), targetAudience.trim(), loc]
          .filter(Boolean)
          .slice(0, 6)
      )
    );
    if (kws.length > 0 && !seoKeywords.trim()) {
      setSeoKeywords(kws.join(", "));
    }
  }

  function buildFieldValues() {
    return {
      parent_company: parentCompany.trim(),
      brand_category: brandCategory.trim(),
      flagship_offerings: flagshipOfferings.trim(),
      origin_story: originStory.trim(),
      distribution_channels: distributionChannels,
      distribution_channels_other: distributionChannels.includes("Other")
        ? distributionChannelsOther.trim()
        : "",
      brand_origin_city: brandOriginCity.trim(),
      brand_origin_state: brandOriginState.trim(),
      brand_origin_country: brandOriginCountry.trim(),
      legal_company_name: legalCompanyName.trim(),
      ownership_type: ownershipType,
      founders_list: foundersList.filter((f) => f.name.trim() || f.role.trim()),
      leadership_list: leadershipList.filter((l) => l.name.trim() || l.role.trim()),
      products_list: productsList.filter((p) => p.name.trim() || p.description.trim() || p.category.trim()),
      services_list: servicesList.filter((s) => s.name.trim() || s.description.trim()),
      brand_usp: brandUsp.trim(),
      target_audience: targetAudience.trim(),
      customer_segment: customerSegment.trim(),
      industry_segment: industrySegment.trim(),
      market_presence: marketPresence,
      operational_locations: operationalLocations.filter(
        (loc) => loc.city.trim() || loc.state.trim() || loc.country.trim()
      ),
      awards_recognition: awardsRecognition.filter(
        (a) => a.name.trim() || a.organization.trim() || a.year.trim()
      ),
      brand_certifications: brandCertifications.filter(
        (c) => c.name.trim() || c.authority.trim() || (c.year ?? "").trim()
      ),
      brand_milestones: brandMilestones.filter(
        (m) => m.title.trim() || m.description.trim() || m.year.trim()
      ),
      strategic_partnerships: strategicPartnerships.filter(
        (p) => p.name.trim() || p.description.trim() || (p.website ?? "").trim()
      ),
      available_for_franchise: availableForFranchise,
      available_for_dealership: availableForDealership,
      franchise_inquiry_link:
        availableForFranchise || availableForDealership ? franchiseInquiryLink.trim() : "",
      csr_initiatives: csrInitiatives.filter(
        (c) => c.name.trim() || c.description.trim() || (c.link ?? "").trim()
      ),
      official_references: officialReferences,
      seo_keywords: seoKeywords.trim(),
      canonical_url: canonicalUrl.trim(),
      og_image_url: ogImageUrl.trim(),
      brand_declaration_accepted: brandDeclarationAccepted,
    };
  }

  function buildPayload(overrideMedia?: { logoUrl?: string; coverUrl?: string; gallery?: ProfileMedia[] }) {
    const parsedYear = Number(establishedYear);
    return {
      categoryId: brandCategoryId,
      displayName: displayName.trim(),
      tagline: tagline.trim(),
      overview: overview.trim(),
      description: description.trim(),
      primaryIndustryOrRole: industrySegment.trim() || brandCategory.trim() || "",
      establishedYear: establishedYear && Number.isInteger(parsedYear) ? parsedYear : null,
      addressLine1: addressLine1.trim(),
      addressLine2: addressLine2.trim(),
      city: city.trim(),
      district: district.trim(),
      state: state.trim(),
      pinCode: pinCode.trim(),
      country: country.trim() || "India",
      publicEmail: publicEmail.trim(),
      publicPhoneCountryCode,
      publicPhone: publicPhone.trim(),
      websiteUrl: websiteUrl.trim(),
      socialLinks: {
        linkedin: linkedin.trim(),
        facebook: facebook.trim(),
        instagram: instagram.trim(),
        x: xHandle.trim(),
        youtube: youtube.trim(),
        whatsapp: whatsapp.trim(),
        google_maps: googleMaps.trim(),
      },
      logoUrl: overrideMedia?.logoUrl !== undefined ? overrideMedia.logoUrl : logoUrl.trim(),
      coverUrl: overrideMedia?.coverUrl !== undefined ? overrideMedia.coverUrl : coverUrl.trim(),
      seoTitle: seoTitle.trim() || displayName.trim(),
      seoDescription:
        seoDescription.trim() ||
        tagline.trim() ||
        overview.trim().slice(0, 155),
      fieldValues: buildFieldValues(),
      sections: sections.filter((s) => s.title.trim() || s.content.trim()),
      ...(isStagedEdit ? { stagedMedia: overrideMedia?.gallery ?? galleryMedia } : {}),
    };
  }

  async function uploadFileToServer(
    file: File,
    purpose: "logo" | "cover" | "gallery",
    targetId: string
  ) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("purpose", purpose);
    fd.append("profileId", targetId);

    const res = await fetch("/api/upload", {
      method: "POST",
      credentials: "same-origin",
      body: fd,
    });
    const parsed = await parseApiResponse(res);
    if (!parsed.ok) {
      throw new Error(parsed.message || "Media upload failed");
    }
    return parsed.data as {
      publicUrl: string;
      media?: ProfileMedia;
    };
  }

  async function processMediaSelected(file: File, purpose: "logo" | "cover" | "gallery") {
    setMediaError(null);
    setMediaSuccess(null);

    const err = validateImageFile(file);
    if (err) {
      setMediaError(err);
      return;
    }

    let targetId: string | null = profileId || null;
    if (!targetId && displayName.trim().length >= 2) {
      targetId = await saveDraft({ skipRedirect: true });
    }

    if (!targetId) {
      const previewUrl = URL.createObjectURL(file);
      if (purpose === "logo") {
        if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
        setPendingLogo({ file, previewUrl });
        setLogoPreviewBroken(false);
        setMediaSuccess("Cropped brand logo staged. It will upload automatically when you save the draft.");
      } else if (purpose === "cover") {
        if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
        setPendingCover({ file, previewUrl });
        setMediaSuccess("Brand cover staged. It will upload automatically when you save the draft.");
      } else {
        setPendingGallery((prev) => [
          ...prev,
          { localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, file, previewUrl },
        ]);
        setMediaSuccess("Brand gallery image staged. It will upload when you save the draft.");
      }
      return;
    }

    setUploadingPurpose(purpose);
    try {
      const data = await uploadFileToServer(file, purpose, targetId);
      if (purpose === "logo") {
        if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
        setPendingLogo(null);
        setLogoUrl(String(data.publicUrl ?? ""));
        setLogoPreviewBroken(false);
        setMediaSuccess("Cropped brand logo uploaded.");
      } else if (purpose === "cover") {
        if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
        setPendingCover(null);
        setCoverUrl(String(data.publicUrl ?? ""));
        setMediaSuccess("Brand cover image uploaded.");
      } else if (purpose === "gallery" && data.media) {
        setGalleryMedia((prev) => [...prev, data.media as ProfileMedia]);
        setMediaSuccess("Brand gallery image uploaded.");
      }
    } catch (uploadErr) {
      setMediaError(uploadErr instanceof Error ? uploadErr.message : "Upload failed.");
    } finally {
      setUploadingPurpose(null);
    }
  }

  async function handleMediaSelected(file: File | undefined, purpose: "logo" | "cover" | "gallery") {
    if (!file) return;
    setMediaError(null);
    setMediaSuccess(null);

    if (purpose === "logo") {
      const rawErr = validateRawProfileImageFile(file);
      if (rawErr) {
        setMediaError(rawErr);
        return;
      }
      setLogoCropFile(file);
      return;
    }

    await processMediaSelected(file, purpose);
  }

  async function handleClearPrimaryImage(purpose: "logo" | "cover") {
    setMediaError(null);
    setMediaSuccess(null);
    if (purpose === "logo") {
      if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
      setPendingLogo(null);
      setLogoUrl("");
      setLogoPreviewBroken(false);
      if (profileId && canEdit) {
        await fetch(`/api/profiles/${profileId}`, {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPayload({ logoUrl: "" })),
        }).catch(() => null);
      }
      setMediaSuccess("Brand logo removed.");
    } else {
      if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
      setPendingCover(null);
      setCoverUrl("");
      if (profileId && canEdit) {
        await fetch(`/api/profiles/${profileId}`, {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPayload({ coverUrl: "" })),
        }).catch(() => null);
      }
      setMediaSuccess("Brand cover image removed.");
    }
  }

  async function handleDeleteGalleryItem(mediaId: string) {
    if (!profileId) return;
    setMediaError(null);
    setMediaSuccess(null);
    if (isStagedEdit) {
      const nextGallery = galleryMedia.filter((m) => m.id !== mediaId);
      setGalleryMedia(nextGallery);
      await fetch(`/api/profiles/${profileId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload({ gallery: nextGallery })),
      }).catch(() => null);
      setMediaSuccess("Gallery image removed from pending update draft.");
      return;
    }

    setDeletingMediaId(mediaId);
    try {
      const res = await fetch(
        `/api/upload?mediaId=${encodeURIComponent(mediaId)}&profileId=${encodeURIComponent(profileId)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        setMediaError(parsed.message || "Failed to delete gallery image.");
        return;
      }
      setGalleryMedia((prev) => prev.filter((m) => m.id !== mediaId));
      setMediaSuccess("Brand gallery image removed.");
    } finally {
      setDeletingMediaId(null);
    }
  }

  async function uploadRegistrationDocumentForProfile(file: File, targetProfileId: string) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("purpose", "verification");
    fd.append("profileId", targetProfileId);

    const res = await fetch("/api/upload", {
      method: "POST",
      credentials: "same-origin",
      body: fd,
    });
    const parsed = await parseApiResponse(res);
    if (!parsed.ok) {
      throw new Error(parsed.message || "Supporting document upload failed");
    }
    return {
      storagePath: String(parsed.data.storagePath ?? ""),
      fileName: String(parsed.data.fileName ?? file.name),
      mimeType: String(parsed.data.mimeType ?? file.type),
      fileSizeBytes: Number(parsed.data.fileSizeBytes ?? file.size),
    };
  }

  async function syncBrandRegistrations(targetProfileId: string): Promise<boolean> {
    setRegFieldErrors({});
    setRegSectionError(null);
    setRegSectionSuccess(null);

    const nextAdditional = [...regAdditionalEntries];
    for (let i = 0; i < nextAdditional.length; i += 1) {
      const entry = nextAdditional[i];
      if (entry.pendingFile) {
        try {
          const uploaded = await uploadRegistrationDocumentForProfile(
            entry.pendingFile,
            targetProfileId
          );
          nextAdditional[i] = {
            ...entry,
            pendingFile: null,
            supporting_document_path: uploaded.storagePath,
            supporting_document_name: uploaded.fileName,
            supporting_document_mime: uploaded.mimeType,
            supporting_document_size_bytes: uploaded.fileSizeBytes,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Failed to upload supporting document.";
          setRegSectionError(msg);
          setErrorMsg(msg);
          return false;
        }
      }
    }

    const payloadItems = buildRegistrationsSyncPayload(regMainSlots, nextAdditional);
    const localCheck = validateAndNormalizeBrandRegistrations({ items: payloadItems });
    if (!localCheck.ok) {
      setRegFieldErrors(localCheck.fieldErrors);
      setRegSectionError(localCheck.errors[0] || "Please check Section 8 registration details.");
      setErrorMsg(localCheck.errors[0] || "Please check Section 8 registration details.");
      return false;
    }

    if (
      payloadItems.every(
        (item) =>
          item.registration_group === "main" &&
          !item.registration_number.trim() &&
          !item.registration_year
      ) &&
      initialBrandRegistrations.length === 0
    ) {
      return true;
    }

    const res = await fetch(`/api/profiles/${targetProfileId}/registrations`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrations: payloadItems }),
    });
    const parsed = await parseApiResponse(res);
    if (!parsed.ok) {
      const respFieldErrors =
        (parsed.data.fieldErrors as Record<string, string> | undefined) ?? {};
      setRegFieldErrors(respFieldErrors);
      setRegSectionError(parsed.message || "Failed to save Section 8 registrations.");
      setErrorMsg(parsed.message || "Failed to save Section 8 registrations.");
      return false;
    }

    const refreshed = buildInitialSection8State(
      (parsed.data.registrations as BrandRegistrationRecord[] | undefined) ?? []
    );
    setRegMainSlots(refreshed.mainSlots);
    setRegAdditionalEntries(refreshed.additionalEntries);
    setRegSectionSuccess("Business registrations and certifications saved.");
    return true;
  }

  async function saveRegistrationsIndependently() {
    setRegSectionError(null);
    setRegSectionSuccess(null);
    setSavingRegistrations(true);
    try {
      let targetId = profileId || null;
      if (!targetId) {
        if (displayName.trim().length < 2) {
          setRegSectionError(
            "Enter a Brand Name (at least 2 characters) in Section 1 before saving registrations."
          );
          return;
        }
        targetId = await saveDraft({ skipRedirect: true });
        if (!targetId) return;
        return;
      }
      await syncBrandRegistrations(targetId);
    } finally {
      setSavingRegistrations(false);
    }
  }

  async function saveDraft(options?: { skipRedirect?: boolean }): Promise<string | null> {
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors([]);
    setRegFieldErrors({});
    setRegSectionError(null);

    if (displayName.trim().length < 2) {
      setErrorMsg("Please enter a Brand Name (at least 2 characters) to save a draft.");
      return null;
    }

    const regCheck = validateAndNormalizeBrandRegistrations({
      items: buildRegistrationsSyncPayload(regMainSlots, regAdditionalEntries),
    });
    if (!regCheck.ok) {
      setRegFieldErrors(regCheck.fieldErrors);
      setRegSectionError(regCheck.errors[0] || "Please fix Section 8 registration errors.");
      setErrorMsg(regCheck.errors[0] || "Please fix Section 8 registration errors.");
      return null;
    }

    const norm = normalizeBrandFieldValues(buildFieldValues());
    if (norm.error) {
      setErrorMsg(norm.error);
      return null;
    }

    setSaving(true);
    try {
      const endpoint = profileId ? `/api/profiles/${profileId}` : "/api/profiles";
      const method = profileId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        setErrorMsg(parsed.message);
        return null;
      }

      const savedId = (parsed.data.profile as { id?: string } | undefined)?.id ?? "";
      if (savedId && (pendingLogo || pendingCover || pendingGallery.length > 0)) {
        try {
          setUploadingPurpose("staged");
          let nextLogo = logoUrl;
          let nextCover = coverUrl;
          let nextGallery = galleryMedia;

          if (pendingLogo) {
            const up = await uploadFileToServer(pendingLogo.file, "logo", savedId);
            URL.revokeObjectURL(pendingLogo.previewUrl);
            setPendingLogo(null);
            nextLogo = String(up.publicUrl ?? "");
            setLogoUrl(nextLogo);
          }
          if (pendingCover) {
            const up = await uploadFileToServer(pendingCover.file, "cover", savedId);
            URL.revokeObjectURL(pendingCover.previewUrl);
            setPendingCover(null);
            nextCover = String(up.publicUrl ?? "");
            setCoverUrl(nextCover);
          }
          if (pendingGallery.length > 0) {
            const uploadedList: ProfileMedia[] = [];
            for (const g of pendingGallery) {
              const up = await uploadFileToServer(g.file, "gallery", savedId);
              URL.revokeObjectURL(g.previewUrl);
              if (up.media) uploadedList.push(up.media);
            }
            setPendingGallery([]);
            nextGallery = [...galleryMedia, ...uploadedList];
            setGalleryMedia(nextGallery);
          }

          await fetch(`/api/profiles/${savedId}`, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              buildPayload({ logoUrl: nextLogo, coverUrl: nextCover, gallery: nextGallery })
            ),
          }).catch(() => null);
        } catch (photoErr) {
          setMediaError(
            photoErr instanceof Error ? photoErr.message : "Media upload failed after saving draft."
          );
        } finally {
          setUploadingPurpose(null);
        }
      }

      if (!profileId && savedId) {
        setProfileId(savedId);
        if (!options?.skipRedirect && typeof window !== "undefined") {
          window.history.replaceState(null, "", `/dashboard/profiles/${savedId}/edit`);
        }
      }

      if (savedId) {
        const regSaved = await syncBrandRegistrations(savedId);
        if (!regSaved) {
          return null;
        }
      }

      setSuccessMsg(
        initialProfile?.editorial_status === "approved"
          ? "Brand profile changes saved."
          : "Brand profile draft saved."
      );
      return savedId || profileId;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `Failed to save draft: ${err.message}` : "Unexpected error saving draft."
      );
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handlePreviewProfile() {
    if (!canEdit) {
      if (profileId) {
        router.push(`/dashboard/profiles/${profileId}/preview`);
      }
      return;
    }
    const savedId = await saveDraft({ skipRedirect: true });
    if (!savedId) return;
    router.push(`/dashboard/profiles/${savedId}/preview`);
  }

  async function handleSubmitForReview() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors([]);

    const check = validateBrandSubmission({
      displayName,
      overview,
      city,
      state,
      fieldValues: buildFieldValues(),
      requireDeclaration: true,
    });
    if (!check.ok) {
      setValidationErrors(check.errors);
      setErrorMsg(check.errors[0]);
      return;
    }

    setSubmitting(true);
    try {
      const savedId = await saveDraft({ skipRedirect: true });
      if (!savedId) return;

      const res = await fetch(`/api/profiles/${savedId}/submit`, {
        method: "POST",
        credentials: "same-origin",
      });
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        setErrorMsg(parsed.message || "Submission failed.");
        return;
      }

      setSuccessMsg("Brand profile submitted for editorial review.");
      router.push("/dashboard/profiles");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `Submission failed: ${err.message}` : "Submission failed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function addOfficialReference() {
    const clean = refDraft.trim();
    if (!clean) return;
    if (officialReferences.some((r) => r.toLowerCase() === clean.toLowerCase())) return;
    setOfficialReferences((prev) => [...prev, clean]);
    setRefDraft("");
  }

  const effectiveLogoPreview = pendingLogo?.previewUrl || logoUrl;
  const effectiveCoverPreview = pendingCover?.previewUrl || coverUrl;

  return (
    <div className="space-y-6 pb-16">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {isEditing
                ? `Edit Brand Profile: ${initialProfile?.display_name}`
                : "Create Brand Profile"}
            </h1>
            {initialProfile && (
              <>
                <Badge variant="outline">{initialProfile.biznex_id}</Badge>
                <EditorialStatusBadge status={initialProfile.editorial_status} />
                <VerificationStatusBadge status={initialProfile.verification_status} />
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Save incomplete drafts at any time, manage brand gallery & leadership, preview live changes, and submit for editorial review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handlePreviewProfile()}
              disabled={saving || submitting || Boolean(uploadingPurpose)}
            >
              <Eye className="h-4 w-4" /> Preview Profile
            </Button>
          ) : (
            profileId && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/dashboard/profiles/${profileId}/preview`}>
                  <Eye className="h-4 w-4" /> Preview Profile
                </Link>
              </Button>
            )
          )}
          {canEdit && (
            <>
              <Button
                type="button"
                variant={initialProfile?.editorial_status === "approved" ? "royal" : "outline"}
                onClick={() => void saveDraft()}
                disabled={saving || submitting || Boolean(uploadingPurpose)}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {initialProfile?.editorial_status === "approved" ? "Save Changes" : "Save Draft"}
              </Button>
              {initialProfile?.editorial_status !== "approved" && (
                <Button
                  type="button"
                  onClick={() => void handleSubmitForReview()}
                  disabled={saving || submitting || Boolean(uploadingPurpose)}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {initialProfile?.editorial_status === "changes_requested"
                    ? "Resubmit for Review"
                    : "Submit for Review"}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Category Switcher (New Profiles Only) */}
      {!isEditing && categories.length > 1 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Profile Category
          </p>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {categories.map((cat) => {
              const selected = cat.id === brandCategoryId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategoryId(cat.id)}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    selected
                      ? "border-royal-500 bg-royal-50/70 ring-1 ring-royal-500"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <p className="text-xs font-semibold text-navy-900">{cat.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{cat.id_prefix}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Database schema compatibility notice */}
      {!enhancementFieldsInDb && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Enhanced Brand Database Fields Pending</p>
          <p className="mt-1 text-xs">
            Legacy Brand fields (`parent_company`, `brand_category`, `flagship_offerings`, `origin_story`, `distribution_channels`) save immediately. Extended fields require migration{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">
              202612280001_brand_profile_enhancement.sql
            </code>{" "}
            to persist inside `profile_field_values`.
          </p>
        </div>
      )}

      {/* Admin Correction Notes */}
      {correctionNotes.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center gap-2 font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4" />
            Admin Correction Notes ({correctionNotes.filter((n) => !n.is_resolved).length} open)
          </div>
          <ul className="mt-2 space-y-2 text-sm text-amber-900">
            {correctionNotes.map((n) => (
              <li
                key={n.id}
                className="rounded-lg border border-amber-200 bg-white/70 p-2.5 text-xs"
              >
                {n.field_key && <span className="font-semibold">[{n.field_key}] </span>}
                {n.note}{" "}
                {n.is_resolved && (
                  <Badge variant="outline" className="ml-2 text-[10px]">
                    Resolved
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Quick Section Jump Navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
        {SECTION_LINKS.map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-navy-900 transition hover:border-royal-400 hover:text-royal-700"
          >
            {sec.label}
          </a>
        ))}
      </div>

      {/* Feedback Banners */}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-medium">{errorMsg}</p>
          {validationErrors.length > 1 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {!canEdit && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          This Brand profile is currently read-only while editorial review is active.
        </div>
      )}

      {/* SECTION 1 — Core Brand Identity */}
      <Card id="brand-sec-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <Building2 className="h-5 w-5 text-royal-600" />
            Section 1 — Core Brand Identity
          </CardTitle>
          <CardDescription>
            Core brand encyclopedia details, category classification, brand story, and origin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="brand-display-name">
                Brand Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="brand-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., Shridha BrandLift Technologies"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-category-select">
                Industry / Brand Category <span className="text-red-500">*</span>
              </Label>
              <select
                id="brand-category-select"
                value={
                  BRAND_CATEGORIES.includes(brandCategory as (typeof BRAND_CATEGORIES)[number])
                    ? brandCategory
                    : brandCategory
                    ? "__custom__"
                    : ""
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== "__custom__") {
                    setBrandCategory(val);
                  }
                }}
                disabled={!canEdit}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-navy-900 focus:border-royal-500 focus:outline-none"
              >
                <option value="">Select Brand Category...</option>
                {BRAND_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                {brandCategory &&
                  !BRAND_CATEGORIES.includes(brandCategory as (typeof BRAND_CATEGORIES)[number]) && (
                    <option value="__custom__">Custom: {brandCategory}</option>
                  )}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="brand-tagline">Brand Tagline</Label>
              <Input
                id="brand-tagline"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., Building Brands. Creating Impact."
                maxLength={160}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-established-year">Year Established</Label>
              <Input
                id="brand-established-year"
                type="number"
                min={1800}
                max={new Date().getUTCFullYear() + 1}
                value={establishedYear}
                onChange={(e) => setEstablishedYear(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., 2021"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="brand-overview">
              Brand Overview <span className="text-red-500">*</span>
            </Label>
            <Textarea
              id="brand-overview"
              rows={4}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              disabled={!canEdit}
              placeholder="Concise, neutral encyclopedia overview of the brand, what it builds or offers, and who it serves."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="brand-origin-story">Brand History / Origin Story</Label>
            <Textarea
              id="brand-origin-story"
              rows={3}
              value={originStory}
              onChange={(e) => setOriginStory(e.target.value)}
              disabled={!canEdit}
              placeholder="How the brand started, key inflection points, and evolution over time."
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Brand Origin (Founding Place — Kept Separate from Headquarters)
              </p>
              <a
                href="#brand-sec-5"
                className="text-xs font-medium text-royal-600 hover:underline"
              >
                Website & Headquarters in Section 5 ↓
              </a>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="brand-origin-city">Origin City</Label>
                <Input
                  id="brand-origin-city"
                  value={brandOriginCity}
                  onChange={(e) => setBrandOriginCity(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g., Gondia"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="brand-origin-state">Origin State</Label>
                <Input
                  id="brand-origin-state"
                  value={brandOriginState}
                  onChange={(e) => setBrandOriginState(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g., Maharashtra"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="brand-origin-country">Origin Country</Label>
                <Input
                  id="brand-origin-country"
                  value={brandOriginCountry}
                  onChange={(e) => setBrandOriginCountry(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g., India"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 2 — Ownership & Leadership */}
      <Card id="brand-sec-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <Users className="h-5 w-5 text-royal-600" />
            Section 2 — Ownership & Leadership
          </CardTitle>
          <CardDescription>
            Legal structure, parent company, founders, and executive leadership. All fields optional.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="brand-legal-company">Legal Company Name</Label>
              <Input
                id="brand-legal-company"
                value={legalCompanyName}
                onChange={(e) => setLegalCompanyName(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., Shridha Technologies Pvt. Ltd."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-parent-company">Parent Company</Label>
              <Input
                id="brand-parent-company"
                value={parentCompany}
                onChange={(e) => setParentCompany(e.target.value)}
                disabled={!canEdit}
                placeholder="Optional parent entity"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-ownership-type">Ownership Type</Label>
              <select
                id="brand-ownership-type"
                value={ownershipType}
                onChange={(e) => setOwnershipType(e.target.value as BrandOwnershipType | "")}
                disabled={!canEdit}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-navy-900 focus:border-royal-500 focus:outline-none"
              >
                <option value="">Select Ownership Type...</option>
                {BRAND_OWNERSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Repeatable Founders / Co-Founders */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Founders & Co-Founders</h3>
                <p className="text-xs text-slate-500">Add one or more founders and their founding roles.</p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = foundersList.length;
                    setFoundersList((prev) => [...prev, { name: "", role: "Founder" }]);
                    setEditingFounderIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Founder
                </Button>
              )}
            </div>

            {foundersList.length === 0 ? (
              <p className="text-xs text-slate-500">No founders added yet.</p>
            ) : (
              <div className="space-y-2.5">
                {foundersList.map((item, idx) => {
                  const isEditingRow = canEdit && editingFounderIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      {isEditingRow ? (
                        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">Person Name</Label>
                            <Input
                              value={item.name}
                              onChange={(e) =>
                                setFoundersList((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="Full Name"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Designation / Role</Label>
                            <Input
                              value={item.role}
                              onChange={(e) =>
                                setFoundersList((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, role: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., Founder & CEO"
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => setEditingFounderIdx(null)}
                            >
                              <Check className="h-3.5 w-3.5" /> Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setFoundersList((prev) => prev.filter((_, i) => i !== idx));
                                setEditingFounderIdx(null);
                              }}
                              aria-label="Remove founder"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {item.name || "Unnamed Founder"}
                            </p>
                            {item.role && <p className="text-xs text-slate-600">{item.role}</p>}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingFounderIdx(idx)}
                                aria-label="Edit founder"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setFoundersList((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove founder"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Repeatable Current Leadership / CEO / Brand Head */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">
                  Current Leadership (CEO / MD / Brand Head)
                </h3>
                <p className="text-xs text-slate-500">
                  Add key executives leading operations and brand strategy.
                </p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = leadershipList.length;
                    setLeadershipList((prev) => [...prev, { name: "", role: "" }]);
                    setEditingLeaderIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Executive
                </Button>
              )}
            </div>

            {leadershipList.length === 0 ? (
              <p className="text-xs text-slate-500">No leadership entries added yet.</p>
            ) : (
              <div className="space-y-2.5">
                {leadershipList.map((item, idx) => {
                  const isEditingRow = canEdit && editingLeaderIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      {isEditingRow ? (
                        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">Person Name</Label>
                            <Input
                              value={item.name}
                              onChange={(e) =>
                                setLeadershipList((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="Full Name"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Designation / Role</Label>
                            <Input
                              value={item.role}
                              onChange={(e) =>
                                setLeadershipList((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, role: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., Managing Director / Brand Head"
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => setEditingLeaderIdx(null)}
                            >
                              <Check className="h-3.5 w-3.5" /> Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setLeadershipList((prev) => prev.filter((_, i) => i !== idx));
                                setEditingLeaderIdx(null);
                              }}
                              aria-label="Remove executive"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {item.name || "Unnamed Executive"}
                            </p>
                            {item.role && <p className="text-xs text-slate-600">{item.role}</p>}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingLeaderIdx(idx)}
                                aria-label="Edit executive"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setLeadershipList((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove executive"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* SECTION 3 — Products, Services & Market Presence */}
      <Card id="brand-sec-3">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <Package className="h-5 w-5 text-royal-600" />
            Section 3 — Products, Services & Market Presence
          </CardTitle>
          <CardDescription>
            Catalog products and services, highlight your Brand USP, target market, distribution channels, and operational locations.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Products (Repeatable) */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Products</h3>
                <p className="text-xs text-slate-500">Add structured products offered under this brand.</p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = productsList.length;
                    setProductsList((prev) => [...prev, { name: "", description: "", category: "" }]);
                    setEditingProductIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Product
                </Button>
              )}
            </div>

            {productsList.length === 0 ? (
              <p className="text-xs text-slate-500">No structured products added yet.</p>
            ) : (
              <div className="space-y-2.5">
                {productsList.map((prod, idx) => {
                  const isEditingRow = canEdit && editingProductIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      {isEditingRow ? (
                        <div className="space-y-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label className="text-xs">Product Name</Label>
                              <Input
                                value={prod.name}
                                onChange={(e) =>
                                  setProductsList((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                  )
                                }
                                placeholder="e.g., BrandLift Studio Suite"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Product Category</Label>
                              <Input
                                value={prod.category}
                                onChange={(e) =>
                                  setProductsList((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, category: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="e.g., SaaS / Apparel / Skincare"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Short Description</Label>
                            <Textarea
                              rows={2}
                              value={prod.description}
                              onChange={(e) =>
                                setProductsList((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, description: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Key purpose or differentiator of this product."
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button type="button" size="sm" onClick={() => setEditingProductIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Save Entry
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setProductsList((prev) => prev.filter((_, i) => i !== idx));
                                setEditingProductIdx(null);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium text-navy-900">
                                {prod.name || "Untitled Product"}
                              </p>
                              {prod.category && (
                                <Badge variant="outline" className="text-[11px]">
                                  {prod.category}
                                </Badge>
                              )}
                            </div>
                            {prod.description && (
                              <p className="mt-1 text-xs text-slate-600">{prod.description}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingProductIdx(idx)}
                                aria-label="Edit product"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setProductsList((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove product"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Services (Repeatable) */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Services</h3>
                <p className="text-xs text-slate-500">Add structured services provided by the brand.</p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = servicesList.length;
                    setServicesList((prev) => [...prev, { name: "", description: "" }]);
                    setEditingServiceIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Service
                </Button>
              )}
            </div>

            {servicesList.length === 0 ? (
              <p className="text-xs text-slate-500">No structured services added yet.</p>
            ) : (
              <div className="space-y-2.5">
                {servicesList.map((srv, idx) => {
                  const isEditingRow = canEdit && editingServiceIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      {isEditingRow ? (
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <Label className="text-xs">Service Name</Label>
                            <Input
                              value={srv.name}
                              onChange={(e) =>
                                setServicesList((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., Brand Strategy & Digital Positioning"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Short Description</Label>
                            <Textarea
                              rows={2}
                              value={srv.description}
                              onChange={(e) =>
                                setServicesList((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, description: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Overview of deliverables or client scope."
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button type="button" size="sm" onClick={() => setEditingServiceIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Save Entry
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setServicesList((prev) => prev.filter((_, i) => i !== idx));
                                setEditingServiceIdx(null);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {srv.name || "Untitled Service"}
                            </p>
                            {srv.description && (
                              <p className="mt-1 text-xs text-slate-600">{srv.description}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingServiceIdx(idx)}
                                aria-label="Edit service"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setServicesList((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove service"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="brand-usp">Brand USP (Unique Selling Proposition)</Label>
              <Textarea
                id="brand-usp"
                rows={3}
                value={brandUsp}
                onChange={(e) => setBrandUsp(e.target.value)}
                disabled={!canEdit}
                placeholder="What makes this brand uniquely distinct in its category or market?"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-flagship-offerings">
                Flagship Offerings Summary (Optional / Legacy Fallback)
              </Label>
              <Textarea
                id="brand-flagship-offerings"
                rows={3}
                value={flagshipOfferings}
                onChange={(e) => setFlagshipOfferings(e.target.value)}
                disabled={!canEdit}
                placeholder="Optional summary of flagship lines (preserved for existing profiles)."
              />
            </div>
          </div>

          {/* Target Market & Market Presence */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="brand-target-audience">Target Audience</Label>
              <Input
                id="brand-target-audience"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., SMB Founders, Young Professionals"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brand-customer-segment">Customer Segment</Label>
              <Input
                id="brand-customer-segment"
                value={customerSegment}
                onChange={(e) => setCustomerSegment(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., B2B, D2C, Enterprise"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brand-industry-segment">Industry Segment</Label>
              <Input
                id="brand-industry-segment"
                value={industrySegment}
                onChange={(e) => setIndustrySegment(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., Martech & Brand Strategy"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brand-market-presence">Market Presence</Label>
              <select
                id="brand-market-presence"
                value={marketPresence}
                onChange={(e) => setMarketPresence(e.target.value as BrandMarketPresence | "")}
                disabled={!canEdit}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-navy-900 focus:border-royal-500 focus:outline-none"
              >
                <option value="">Select Scale...</option>
                {BRAND_MARKET_PRESENCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Availability & Distribution Channels */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <Label className="text-sm font-semibold text-navy-900">
              Availability & Distribution Channels
            </Label>
            <div className="flex flex-wrap gap-2">
              {BRAND_DISTRIBUTION_CHANNELS.map((ch) => {
                const active = distributionChannels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => toggleDistributionChannel(ch)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-royal-600 bg-royal-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-royal-300"
                    }`}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>

            {knownLegacyExtraChannels.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
                <span>Legacy channel entries:</span>
                {knownLegacyExtraChannels.map((legacyCh) => (
                  <span
                    key={legacyCh}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs"
                  >
                    {legacyCh}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => toggleDistributionChannel(legacyCh)}
                        aria-label={`Remove ${legacyCh}`}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {distributionChannels.includes("Other") && (
              <div className="pt-2">
                <Label htmlFor="brand-dist-other" className="text-xs">
                  Specify Other Distribution Channels
                </Label>
                <Input
                  id="brand-dist-other"
                  className="mt-1"
                  value={distributionChannelsOther}
                  onChange={(e) => setDistributionChannelsOther(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g., B2B Export Partners, Institutional Supply"
                />
              </div>
            )}
          </div>

          {/* Operational Locations (Repeatable) */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Operational Locations</h3>
                <p className="text-xs text-slate-500">
                  Add cities, states, and countries where the brand operates or serves customers.
                </p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = operationalLocations.length;
                    setOperationalLocations((prev) => [
                      ...prev,
                      { city: "", state: "", country: "India" },
                    ]);
                    setEditingOpLocIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Location
                </Button>
              )}
            </div>

            {operationalLocations.length === 0 ? (
              <p className="text-xs text-slate-500">No additional operational locations added yet.</p>
            ) : (
              <div className="space-y-2">
                {operationalLocations.map((loc, idx) => {
                  const isEditingRow = canEdit && editingOpLocIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      {isEditingRow ? (
                        <div className="grid gap-2.5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">City</Label>
                            <Input
                              value={loc.city}
                              onChange={(e) =>
                                setOperationalLocations((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, city: e.target.value } : row))
                                )
                              }
                              placeholder="City"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">State</Label>
                            <Input
                              value={loc.state}
                              onChange={(e) =>
                                setOperationalLocations((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, state: e.target.value } : row))
                                )
                              }
                              placeholder="State"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Country</Label>
                            <Input
                              value={loc.country}
                              onChange={(e) =>
                                setOperationalLocations((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, country: e.target.value } : row))
                                )
                              }
                              placeholder="Country"
                            />
                          </div>
                          <div className="flex gap-1">
                            <Button type="button" size="sm" onClick={() => setEditingOpLocIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setOperationalLocations((prev) => prev.filter((_, i) => i !== idx));
                                setEditingOpLocIdx(null);
                              }}
                              aria-label="Remove location"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm text-navy-900">
                            {[loc.city, loc.state, loc.country].filter(Boolean).join(", ") ||
                              "Empty location"}
                          </p>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingOpLocIdx(idx)}
                                aria-label="Edit location"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setOperationalLocations((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove location"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* SECTION 4 — Brand Authority, Recognition & Network/CSR */}
      <Card id="brand-sec-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <Award className="h-5 w-5 text-royal-600" />
            Section 4 — Brand Authority, Recognition & Expansion
          </CardTitle>
          <CardDescription>
            Awards, certifications, milestones, strategic partnerships, optional franchise/dealership availability, and CSR initiatives.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Note: Contributor-submitted awards, certifications, milestones, and partnerships are editorial profile entries and do not automatically grant verified platform status.
          </div>

          {/* Awards & Recognition */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-navy-900">Awards & Recognition</h3>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = awardsRecognition.length;
                    setAwardsRecognition((prev) => [...prev, { name: "", organization: "", year: "" }]);
                    setEditingAwardIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Award
                </Button>
              )}
            </div>
            {awardsRecognition.length === 0 ? (
              <p className="text-xs text-slate-500">No awards added yet.</p>
            ) : (
              <div className="space-y-2">
                {awardsRecognition.map((aw, idx) => {
                  const isEditingRow = canEdit && editingAwardIdx === idx;
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      {isEditingRow ? (
                        <div className="grid gap-2.5 sm:grid-cols-[1.2fr_1fr_110px_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">Award Name</Label>
                            <Input
                              value={aw.name}
                              onChange={(e) =>
                                setAwardsRecognition((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="Award Name"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Awarding Organization</Label>
                            <Input
                              value={aw.organization}
                              onChange={(e) =>
                                setAwardsRecognition((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, organization: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Organization"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Year</Label>
                            <Input
                              value={aw.year}
                              onChange={(e) =>
                                setAwardsRecognition((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, year: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., 2025"
                            />
                          </div>
                          <div className="flex gap-1">
                            <Button type="button" size="sm" onClick={() => setEditingAwardIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setAwardsRecognition((prev) => prev.filter((_, i) => i !== idx));
                                setEditingAwardIdx(null);
                              }}
                              aria-label="Remove award"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {aw.name || "Untitled Award"} {aw.year ? `(${aw.year})` : ""}
                            </p>
                            {aw.organization && (
                              <p className="text-xs text-slate-600">{aw.organization}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingAwardIdx(idx)}
                                aria-label="Edit award"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setAwardsRecognition((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove award"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Certifications */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-navy-900">Certifications</h3>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = brandCertifications.length;
                    setBrandCertifications((prev) => [...prev, { name: "", authority: "", year: "" }]);
                    setEditingCertIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Certification
                </Button>
              )}
            </div>
            {brandCertifications.length === 0 ? (
              <p className="text-xs text-slate-500">No certifications added yet.</p>
            ) : (
              <div className="space-y-2">
                {brandCertifications.map((cert, idx) => {
                  const isEditingRow = canEdit && editingCertIdx === idx;
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      {isEditingRow ? (
                        <div className="grid gap-2.5 sm:grid-cols-[1.2fr_1fr_110px_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">Certification Name</Label>
                            <Input
                              value={cert.name}
                              onChange={(e) =>
                                setBrandCertifications((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., ISO 9001:2015"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Issuing Authority</Label>
                            <Input
                              value={cert.authority}
                              onChange={(e) =>
                                setBrandCertifications((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, authority: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Issuing Body"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Year (Optional)</Label>
                            <Input
                              value={cert.year ?? ""}
                              onChange={(e) =>
                                setBrandCertifications((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, year: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., 2024"
                            />
                          </div>
                          <div className="flex gap-1">
                            <Button type="button" size="sm" onClick={() => setEditingCertIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setBrandCertifications((prev) => prev.filter((_, i) => i !== idx));
                                setEditingCertIdx(null);
                              }}
                              aria-label="Remove certification"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {cert.name || "Untitled Certification"}{" "}
                              {cert.year ? `(${cert.year})` : ""}
                            </p>
                            {cert.authority && (
                              <p className="text-xs text-slate-600">{cert.authority}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingCertIdx(idx)}
                                aria-label="Edit certification"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setBrandCertifications((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove certification"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Brand Milestones */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <History className="h-4 w-4 text-royal-600" /> Brand Milestones
              </h3>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = brandMilestones.length;
                    setBrandMilestones((prev) => [...prev, { title: "", description: "", year: "" }]);
                    setEditingMilestoneIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Milestone
                </Button>
              )}
            </div>
            {brandMilestones.length === 0 ? (
              <p className="text-xs text-slate-500">No milestones added yet.</p>
            ) : (
              <div className="space-y-2">
                {brandMilestones.map((ms, idx) => {
                  const isEditingRow = canEdit && editingMilestoneIdx === idx;
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      {isEditingRow ? (
                        <div className="space-y-2.5">
                          <div className="grid gap-2.5 sm:grid-cols-[1fr_140px]">
                            <div className="space-y-1">
                              <Label className="text-xs">Milestone Title</Label>
                              <Input
                                value={ms.title}
                                onChange={(e) =>
                                  setBrandMilestones((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                                  )
                                }
                                placeholder="e.g., 100+ Partner Brands Onboarded"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Year</Label>
                              <Input
                                value={ms.year}
                                onChange={(e) =>
                                  setBrandMilestones((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, year: e.target.value } : row))
                                  )
                                }
                                placeholder="e.g., 2024"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Description</Label>
                            <Textarea
                              rows={2}
                              value={ms.description}
                              onChange={(e) =>
                                setBrandMilestones((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, description: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Context on why this milestone mattered."
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <Button type="button" size="sm" onClick={() => setEditingMilestoneIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Save Entry
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setBrandMilestones((prev) => prev.filter((_, i) => i !== idx));
                                setEditingMilestoneIdx(null);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {ms.title || "Untitled Milestone"} {ms.year ? `(${ms.year})` : ""}
                            </p>
                            {ms.description && (
                              <p className="mt-1 text-xs text-slate-600">{ms.description}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingMilestoneIdx(idx)}
                                aria-label="Edit milestone"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setBrandMilestones((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove milestone"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Strategic Partnerships */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <Handshake className="h-4 w-4 text-royal-600" /> Strategic Partnerships
              </h3>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = strategicPartnerships.length;
                    setStrategicPartnerships((prev) => [
                      ...prev,
                      { name: "", description: "", website: "" },
                    ]);
                    setEditingPartnerIdx(nextIdx);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Partnership
                </Button>
              )}
            </div>
            {strategicPartnerships.length === 0 ? (
              <p className="text-xs text-slate-500">No strategic partnerships added yet.</p>
            ) : (
              <div className="space-y-2">
                {strategicPartnerships.map((pt, idx) => {
                  const isEditingRow = canEdit && editingPartnerIdx === idx;
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      {isEditingRow ? (
                        <div className="space-y-2.5">
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label className="text-xs">Partner Name</Label>
                              <Input
                                value={pt.name}
                                onChange={(e) =>
                                  setStrategicPartnerships((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                  )
                                }
                                placeholder="Partner Brand / Organization"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Partner Website (Optional)</Label>
                              <Input
                                type="url"
                                value={pt.website ?? ""}
                                onChange={(e) =>
                                  setStrategicPartnerships((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, website: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="https://partner.example.com"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Partnership Description</Label>
                            <Textarea
                              rows={2}
                              value={pt.description}
                              onChange={(e) =>
                                setStrategicPartnerships((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, description: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Nature of collaboration or alliance."
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <Button type="button" size="sm" onClick={() => setEditingPartnerIdx(null)}>
                              <Check className="h-3.5 w-3.5" /> Save Entry
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setStrategicPartnerships((prev) => prev.filter((_, i) => i !== idx));
                                setEditingPartnerIdx(null);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-navy-900">
                              {pt.name || "Untitled Partner"}
                            </p>
                            {pt.description && (
                              <p className="mt-1 text-xs text-slate-600">{pt.description}</p>
                            )}
                            {pt.website && (
                              <p className="mt-1 text-xs text-royal-600 break-all">{pt.website}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingPartnerIdx(idx)}
                                aria-label="Edit partnership"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setStrategicPartnerships((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove partnership"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Network (Franchise / Dealership) & CSR */}
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
            <h3 className="text-sm font-semibold text-navy-900">
              Franchise, Dealership & Sustainability / CSR (Optional)
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-xs font-medium">Available for Franchise?</Label>
                <div className="flex gap-2">
                  {[
                    { label: "Yes", value: true },
                    { label: "No", value: false },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setAvailableForFranchise(opt.value)}
                      className={`rounded-md border px-3.5 py-1.5 text-xs font-medium transition ${
                        availableForFranchise === opt.value
                          ? "border-royal-600 bg-royal-600 text-white"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium">Available for Dealership / Distributorship?</Label>
                <div className="flex gap-2">
                  {[
                    { label: "Yes", value: true },
                    { label: "No", value: false },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setAvailableForDealership(opt.value)}
                      className={`rounded-md border px-3.5 py-1.5 text-xs font-medium transition ${
                        availableForDealership === opt.value
                          ? "border-royal-600 bg-royal-600 text-white"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {(availableForFranchise || availableForDealership) && (
              <div className="space-y-1.5">
                <Label htmlFor="brand-franchise-inquiry-link">
                  Franchise / Dealership Partner Inquiry Link (Optional https:// URL or page)
                </Label>
                <Input
                  id="brand-franchise-inquiry-link"
                  type="url"
                  value={franchiseInquiryLink}
                  onChange={(e) => setFranchiseInquiryLink(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://yourbrand.com/partner-with-us"
                />
              </div>
            )}

            {/* CSR / Sustainability Initiatives */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-navy-900">
                  CSR & Sustainability Initiatives (Optional)
                </Label>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const nextIdx = csrInitiatives.length;
                      setCsrInitiatives((prev) => [...prev, { name: "", description: "", link: "" }]);
                      setEditingCsrIdx(nextIdx);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add CSR Initiative
                  </Button>
                )}
              </div>

              {csrInitiatives.map((csr, idx) => {
                const isEditingRow = canEdit && editingCsrIdx === idx;
                return (
                  <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3">
                    {isEditingRow ? (
                      <div className="space-y-2.5">
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Initiative Name</Label>
                            <Input
                              value={csr.name}
                              onChange={(e) =>
                                setCsrInitiatives((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="e.g., Green Packaging Drive"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Initiative Link (Optional)</Label>
                            <Input
                              type="url"
                              value={csr.link ?? ""}
                              onChange={(e) =>
                                setCsrInitiatives((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, link: e.target.value } : row))
                                )
                              }
                              placeholder="https://..."
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Short Impact Description</Label>
                          <Textarea
                            rows={2}
                            value={csr.description}
                            onChange={(e) =>
                              setCsrInitiatives((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, description: e.target.value } : row
                                )
                              )
                            }
                            placeholder="Brief description of sustainability or social initiative."
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <Button type="button" size="sm" onClick={() => setEditingCsrIdx(null)}>
                            <Check className="h-3.5 w-3.5" /> Save Entry
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setCsrInitiatives((prev) => prev.filter((_, i) => i !== idx));
                              setEditingCsrIdx(null);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-navy-900">
                            {csr.name || "Untitled Initiative"}
                          </p>
                          {csr.description && (
                            <p className="mt-0.5 text-xs text-slate-600">{csr.description}</p>
                          )}
                          {csr.link && <p className="mt-0.5 text-xs text-royal-600 break-all">{csr.link}</p>}
                        </div>
                        {canEdit && (
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingCsrIdx(idx)}
                              aria-label="Edit CSR initiative"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setCsrInitiatives((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove CSR initiative"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 5 — Location & Public Contact */}
      <Card id="brand-sec-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <MapPin className="h-5 w-5 text-royal-600" />
            Section 5 — Headquarters & Public Contact Information
          </CardTitle>
          <CardDescription>
            Corporate headquarters location (separate from Brand Origin and Operational Regions) and single consolidated public contact section.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-navy-900">Headquarters Location</h3>
              <a
                href="#brand-sec-3"
                className="text-xs font-medium text-royal-600 hover:underline"
              >
                Operational Locations ({operationalLocations.length}) in Section 3 ↑
              </a>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-addr1">Headquarters Address Line 1</Label>
                <Input
                  id="brand-hq-addr1"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Building, Corporate Park, Street"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-addr2">Headquarters Address Line 2</Label>
                <Input
                  id="brand-hq-addr2"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Landmark / Locality (optional)"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-country">Country</Label>
                <SearchableCombobox
                  id="brand-hq-country"
                  value={country}
                  onChange={setCountry}
                  options={[...SUPPORTED_COUNTRIES]}
                  disabled={!canEdit}
                  placeholder="India"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-state">
                  HQ State <span className="text-red-500">*</span>
                </Label>
                {isIndiaLocation ? (
                  <SearchableCombobox
                    id="brand-hq-state"
                    value={state}
                    onChange={(next) => {
                      setState(next);
                      setDistrict("");
                    }}
                    options={stateOptions}
                    disabled={!canEdit}
                    placeholder="Select State / UT"
                  />
                ) : (
                  <Input
                    id="brand-hq-state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    disabled={!canEdit}
                    placeholder="State / Province"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-district">District</Label>
                {isIndiaLocation ? (
                  <SearchableCombobox
                    id="brand-hq-district"
                    value={district}
                    onChange={setDistrict}
                    options={districtOptions}
                    disabled={!canEdit}
                    placeholder="Select District"
                  />
                ) : (
                  <Input
                    id="brand-hq-district"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={!canEdit}
                    placeholder="County / District"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-hq-city">
                  HQ City <span className="text-red-500">*</span>
                </Label>
                {isIndiaLocation ? (
                  <SearchableCombobox
                    id="brand-hq-city"
                    value={city}
                    onChange={setCity}
                    options={citySuggestions}
                    disabled={!canEdit}
                    placeholder={citiesLoading ? "Loading cities..." : "Select City"}
                  />
                ) : (
                  <Input
                    id="brand-hq-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    disabled={!canEdit}
                    placeholder="City"
                  />
                )}
              </div>
            </div>

            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="brand-hq-pin">PIN / Postal Code</Label>
              <Input
                id="brand-hq-pin"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., 441601"
                maxLength={12}
              />
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Consolidated Public Contact & Social Channels */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <Globe className="h-4 w-4 text-royal-600" /> Public Contact & Social Links
                </h3>
                <p className="text-xs text-slate-500">
                  Consolidated single contact section. Public display of direct contact links requires an active Business Premium plan.
                </p>
              </div>
              {planEntitlement && !planEntitlement.isPremiumActive && (
                <Badge variant="outline" className="text-[11px] text-amber-800 border-amber-300 bg-amber-50">
                  Free Plan: Contact Links Stored & Masked Publicly Until Upgraded (₹
                  {formatInrFromPaise(planEntitlement.upgradePricePaise)}/yr)
                </Badge>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="brand-public-email">Public Email</Label>
                <Input
                  id="brand-public-email"
                  type="email"
                  value={publicEmail}
                  onChange={(e) => setPublicEmail(e.target.value)}
                  disabled={!canEdit}
                  placeholder="hello@yourbrand.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-public-phone">Public Phone</Label>
                <div className="flex gap-2">
                  <select
                    value={publicPhoneCountryCode}
                    onChange={(e) => setPublicPhoneCountryCode(e.target.value)}
                    disabled={!canEdit}
                    aria-label="Phone country code"
                    className="h-10 w-24 rounded-md border border-slate-200 bg-white px-2 text-xs text-navy-900"
                  >
                    {PHONE_COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <Input
                    id="brand-public-phone"
                    value={publicPhone}
                    onChange={(e) => setPublicPhone(e.target.value)}
                    disabled={!canEdit}
                    placeholder="9876543210"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-website">Official Website</Label>
                <Input
                  id="brand-website"
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://yourbrand.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-whatsapp">WhatsApp Number / Link</Label>
                <Input
                  id="brand-whatsapp"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g., +919876543210 or https://wa.me/..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-linkedin">LinkedIn URL</Label>
                <Input
                  id="brand-linkedin"
                  type="url"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://linkedin.com/company/..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-instagram">Instagram URL</Label>
                <Input
                  id="brand-instagram"
                  type="url"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://instagram.com/..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-facebook">Facebook URL</Label>
                <Input
                  id="brand-facebook"
                  type="url"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://facebook.com/..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-youtube">YouTube URL</Label>
                <Input
                  id="brand-youtube"
                  type="url"
                  value={youtube}
                  onChange={(e) => setYoutube(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://youtube.com/@..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-x">X (Twitter) URL</Label>
                <Input
                  id="brand-x"
                  type="url"
                  value={xHandle}
                  onChange={(e) => setXHandle(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://x.com/..."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <Label htmlFor="brand-google-maps">Google Maps HQ Link</Label>
                <Input
                  id="brand-google-maps"
                  type="url"
                  value={googleMaps}
                  onChange={(e) => setGoogleMaps(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://maps.google.com/..."
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 6 — Media & Brand Gallery */}
      <Card id="brand-sec-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <ImageIcon className="h-5 w-5 text-royal-600" />
            Section 6 — Media & Brand Gallery
          </CardTitle>
          <CardDescription>
            Upload, preview, replace, or remove Brand Logo, Cover Image, and Brand Gallery images stored in `profile-media` (JPG, PNG, or WebP up to 5 MB).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {mediaError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {mediaError}
            </div>
          )}
          {mediaSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              {mediaSuccess}
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            {/* Brand Logo */}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-navy-900">Brand Logo</p>
                  <p className="text-xs text-slate-500">Square emblem or wordmark shown on cards & header.</p>
                </div>
                {effectiveLogoPreview && canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleClearPrimaryImage("logo")}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {effectiveLogoPreview && !logoPreviewBroken ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={effectiveLogoPreview}
                      alt="Brand logo preview"
                      onError={() => setLogoPreviewBroken(true)}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="h-8 w-8 text-slate-300" />
                  )}
                </div>

                {canEdit && (
                  <div className="space-y-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleMediaSelected(e.target.files?.[0], "logo");
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={Boolean(uploadingPurpose)}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      {uploadingPurpose === "logo" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {effectiveLogoPreview ? "Replace Logo" : "Upload Logo"}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Cover Image */}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-navy-900">Brand Cover Image</p>
                  <p className="text-xs text-slate-500">Wide banner displayed above the Brand header.</p>
                </div>
                {effectiveCoverPreview && canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleClearPrimaryImage("cover")}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" /> Remove
                  </Button>
                )}
              </div>

              <CoverBannerInstructions />

              {effectiveCoverPreview ? (
                <div className="relative h-28 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={effectiveCoverPreview}
                    alt="Brand cover preview"
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-28 w-full items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                  No cover banner selected
                </div>
              )}

              {canEdit && (
                <div>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleMediaSelected(e.target.files?.[0], "cover");
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(uploadingPurpose)}
                    onClick={() => coverInputRef.current?.click()}
                  >
                    {uploadingPurpose === "cover" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {effectiveCoverPreview ? "Replace Cover Banner" : "Upload Cover Banner"}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Brand Gallery */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-navy-900">Brand Visual Gallery</p>
                <p className="text-xs text-slate-500">
                  Product showcases, packaging, stores, or campaign visuals.
                  {planEntitlement
                    ? planEntitlement.maxGalleryImages > 0
                      ? ` (${galleryMedia.length + pendingGallery.length}/${planEntitlement.maxGalleryImages} images allowed)`
                      : " (Business Premium unlocks up to 10 gallery photos)"
                    : ""}
                </p>
              </div>
              {canEdit && (
                <>
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleMediaSelected(e.target.files?.[0], "gallery");
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      Boolean(uploadingPurpose) ||
                      (planEntitlement !== null && planEntitlement.maxGalleryImages <= 0)
                    }
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    {uploadingPurpose === "gallery" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add Gallery Image
                  </Button>
                </>
              )}
            </div>

            {galleryMedia.length === 0 && pendingGallery.length === 0 ? (
              <p className="text-xs text-slate-500">No gallery images uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {galleryMedia.map((m) => (
                  <div
                    key={m.id}
                    className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={m.public_url}
                      alt={m.alt_text || displayName || "Brand image"}
                      className="h-32 w-full object-cover"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        disabled={deletingMediaId === m.id}
                        onClick={() => void handleDeleteGalleryItem(m.id)}
                        aria-label="Delete gallery image"
                        className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 text-red-600 shadow hover:bg-white"
                      >
                        {deletingMediaId === m.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
                {pendingGallery.map((g) => (
                  <div
                    key={g.localId}
                    className="relative overflow-hidden rounded-lg border border-royal-300 bg-royal-50/30"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.previewUrl} alt="Pending upload" className="h-32 w-full object-cover" />
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-navy-900/80 px-1.5 py-0.5 text-[10px] text-white">
                      Pending Save
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(g.previewUrl);
                        setPendingGallery((prev) => prev.filter((item) => item.localId !== g.localId));
                      }}
                      aria-label="Remove staged gallery image"
                      className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 text-red-600 shadow hover:bg-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* SECTION 7 — Verification, Official Sources, Sections & SEO */}
      <Card id="brand-sec-7">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-lg">
            <ShieldCheck className="h-5 w-5 text-royal-600" />
            Section 7 — Verification, Official Sources & SEO
          </CardTitle>
          <CardDescription>
            Official press/reference links, verification status (read-only), custom encyclopedia sections, SEO metadata, and submission declaration.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Verification Status & Private Documents Handoff */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-royal-600" />
                <span className="text-sm font-semibold text-navy-900">
                  Verification & Editorial Review Status
                </span>
                {initialProfile ? (
                  <>
                    <VerificationStatusBadge status={initialProfile.verification_status} />
                    <EditorialStatusBadge status={initialProfile.editorial_status} />
                  </>
                ) : (
                  <Badge variant="outline">Draft (Unverified)</Badge>
                )}
              </div>
              {profileId && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/dashboard/verification">
                    Manage Private Verification Docs <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              )}
            </div>
            <p className="text-xs text-slate-600">
              {initialProfile?.verification_status === "verified" && lastVerifiedDate
                ? `Last Verified Date: ${formatIstDateTime(lastVerifiedDate, true)}`
                : "Last Verified Date: Not yet verified by BizNexpedia Administration. Private registration or trademark proof uploaded in Verification Requests is never exposed publicly."}
            </p>
          </div>

          {/* Official References / Press Links */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <Label className="text-sm font-semibold text-navy-900">
              Official References / Media & Press Coverage Links
            </Label>
            <p className="text-xs text-slate-500">
              Add official company filings, press releases, Wikipedia/Crunchbase, or independent media articles (`http(s)://`).
            </p>
            {canEdit && (
              <div className="flex gap-2">
                <Input
                  type="url"
                  value={refDraft}
                  onChange={(e) => setRefDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addOfficialReference();
                    }
                  }}
                  placeholder="https://press.example.com/article"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!refDraft.trim()}
                  onClick={addOfficialReference}
                  className="shrink-0"
                >
                  <Plus className="h-4 w-4" /> Add Link
                </Button>
              </div>
            )}

            {officialReferences.length > 0 && (
              <div className="space-y-2">
                {officialReferences.map((refUrl, idx) =>
                  canEdit && editingRefIdx === idx ? (
                    <div key={idx} className="flex gap-2">
                      <Input
                        type="url"
                        value={refEditValue}
                        onChange={(e) => setRefEditValue(e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (refEditValue.trim()) {
                            setOfficialReferences((prev) =>
                              prev.map((item, i) => (i === idx ? refEditValue.trim() : item))
                            );
                          }
                          setEditingRefIdx(null);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" /> Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingRefIdx(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                    >
                      <span className="truncate text-royal-700">{refUrl}</span>
                      {canEdit && (
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRefIdx(idx);
                              setRefEditValue(refUrl);
                            }}
                            aria-label="Edit reference URL"
                            className="text-slate-400 hover:text-royal-600"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOfficialReferences((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove reference URL"
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {/* Extended Narrative & Custom Encyclopedia Sections */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="brand-detailed-description">
                Detailed Encyclopedia Narrative (Optional)
              </Label>
              <Textarea
                id="brand-detailed-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canEdit}
                placeholder="Longer neutral encyclopedia chronicle covering brand architecture, design ethos, or market impact."
              />
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                    <Layers className="h-4 w-4 text-royal-600" /> Custom Encyclopedia Sections
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add custom titled sections such as Quality Standards, Packaging Philosophy, or Flagship Case Studies.
                  </p>
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSections((prev) => [
                        ...prev,
                        { section_type: "custom", title: "", content: "", is_visible: true },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Section
                  </Button>
                )}
              </div>

              {sections.map((sec, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={sec.title}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                        )
                      }
                      disabled={!canEdit}
                      placeholder="Section Title"
                    />
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove section"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    )}
                  </div>
                  <Textarea
                    rows={3}
                    value={sec.content}
                    onChange={(e) =>
                      setSections((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, content: e.target.value } : row))
                      )
                    }
                    disabled={!canEdit}
                    placeholder="Section content..."
                  />
                </div>
              ))}
            </div>
          </div>

          {/* SEO & Metadata */}
          <div className="space-y-4 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <Sparkles className="h-4 w-4 text-royal-600" /> SEO & OpenGraph Discovery
                </h3>
                <p className="text-xs text-slate-500">
                  Customize search engine metadata or auto-generate defaults from your Brand fields.
                </p>
              </div>
              {canEdit && (
                <Button type="button" variant="outline" size="sm" onClick={autoGenerateSeo}>
                  <Sparkles className="h-3.5 w-3.5" /> Auto-generate SEO Defaults
                </Button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="brand-seo-title">SEO Title</Label>
                <Input
                  id="brand-seo-title"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Auto-generated if left blank"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="brand-seo-keywords">SEO Keywords (comma-separated)</Label>
                <Input
                  id="brand-seo-keywords"
                  value={seoKeywords}
                  onChange={(e) => setSeoKeywords(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Brand Name, Industry, City"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brand-seo-desc">Meta Description</Label>
              <Textarea
                id="brand-seo-desc"
                rows={2}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                disabled={!canEdit}
                placeholder="Concise summary for search results (up to 160 characters)."
                maxLength={220}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="brand-canonical-url">Canonical URL (Optional `https://...`)</Label>
                <Input
                  id="brand-canonical-url"
                  type="url"
                  value={canonicalUrl}
                  onChange={(e) => setCanonicalUrl(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Leave blank to use default BizNexpedia URL"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="brand-og-image">OpenGraph Social Image URL (Optional `https://...`)</Label>
                <Input
                  id="brand-og-image"
                  type="url"
                  value={ogImageUrl}
                  onChange={(e) => setOgImageUrl(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Defaults to Brand Cover or Logo"
                />
              </div>
            </div>
          </div>

          {/* Declaration Checkbox */}
          <div className="rounded-lg border border-royal-200 bg-royal-50/60 p-4">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-navy-900">
              <input
                type="checkbox"
                checked={brandDeclarationAccepted}
                onChange={(e) => setBrandDeclarationAccepted(e.target.checked)}
                disabled={!canEdit}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
              />
              <span>
                I confirm that the brand details, media, and official references provided are accurate to the best of my knowledge and agree to the BizNexPedia{" "}
                <Link href="/terms" className="font-medium text-royal-700 underline">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="font-medium text-royal-700 underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </div>
        </CardContent>
      </Card>

      <BrandSection8Registrations
        profileId={profileId || null}
        canEdit={canEdit}
        mainSlots={regMainSlots}
        additionalEntries={regAdditionalEntries}
        onMainSlotsChange={setRegMainSlots}
        onAdditionalEntriesChange={setRegAdditionalEntries}
        onSaveIndependently={saveRegistrationsIndependently}
        onUploadDocument={(file) => uploadRegistrationDocumentForProfile(file, profileId)}
        savingRegistrations={savingRegistrations}
        fieldErrors={regFieldErrors}
        sectionError={regSectionError}
        sectionSuccess={regSectionSuccess}
      />

      {/* Bottom Sticky Action Footer */}
      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handlePreviewProfile()}
            disabled={saving || submitting || Boolean(uploadingPurpose)}
          >
            <Eye className="h-4 w-4" /> Preview Profile
          </Button>
          <Button
            type="button"
            variant={initialProfile?.editorial_status === "approved" ? "royal" : "outline"}
            onClick={() => void saveDraft()}
            disabled={saving || submitting || Boolean(uploadingPurpose)}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {initialProfile?.editorial_status === "approved" ? "Save Changes" : "Save Draft"}
          </Button>
          {initialProfile?.editorial_status !== "approved" && (
            <Button
              type="button"
              onClick={() => void handleSubmitForReview()}
              disabled={saving || submitting || Boolean(uploadingPurpose)}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {initialProfile?.editorial_status === "changes_requested"
                ? "Resubmit for Review"
                : "Submit for Review"}
            </Button>
          )}
        </div>
      )}

      <ProfileImageCropModal
        open={Boolean(logoCropFile)}
        file={logoCropFile}
        cropShape="rounded-square"
        title="Crop Brand Logo"
        description="Reposition and zoom your logo to frame how it appears across cards and header banners."
        onCancel={() => setLogoCropFile(null)}
        onApply={(croppedFile) => {
          setLogoCropFile(null);
          void processMediaSelected(croppedFile, "logo");
        }}
      />
    </div>
  );
}
