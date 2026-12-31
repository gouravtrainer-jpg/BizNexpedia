"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  ImageIcon,
  Loader2,
  Lock,
  Newspaper,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import { SUPPORTED_COUNTRIES } from "@/lib/india/locations";
import {
  WKA_DECLARATION_TEXT,
  WKA_GUARDIAN_RELATIONSHIPS,
  WKA_IMAGE_CONSENT_LABEL,
  WKA_PROFILE_CONSENT_LABEL,
  WKA_TALENT_CATEGORY_OPTIONS,
  getWkaBirthYearOptions,
  normalizeWkaFieldValues,
  sanitizeWkaAchievements,
  sanitizeWkaTalentShowcase,
  validateWkaSubmission,
} from "@/lib/profiles/wka";
import {
  extractSectionMetadata,
  normalizeSlugSegment,
  sanitizeMediaPublications,
} from "@/lib/profiles/iac-wka-shared";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { validateRawProfileImageFile } from "@/lib/media/image-crop";
import { CoverBannerInstructions } from "@/components/forms/cover-banner-hint";
import { ProfileImageCropModal } from "@/components/shared/profile-image-crop-modal";
import {
  AdditionalInfoSectionsCard,
  CreatorFormHeader,
  CreatorSeoSubmissionCard,
  getDescendingYearOptions,
  parseFormApiResponse,
  useLocationCityOptions,
  validateProfileImageFile,
  type AdditionalInfoDraftSection,
} from "@/components/forms/creator-form-shared";
import { SectionImagePicker } from "@/components/forms/section-image-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Textarea } from "@/components/ui/textarea";
import type {
  Category,
  CorrectionNote,
  MediaPublicationEntry,
  Profile,
  ProfileEditRequestRecord,
  ProfileSection,
  WkaAchievementEntry,
  WkaTalentShowcaseEntry,
} from "@/types/database";

interface WkaProfileFormProps {
  categories: Category[];
  wkaCategoryId: string;
  wkaCategoryInDb: boolean;
  onSelectCategoryId: (nextCategoryId: string) => void;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  initialSections?: ProfileSection[];
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
}

const SECTION_LINKS = [
  { id: "wka-sec-1", label: "1. Basic Profile" },
  { id: "wka-sec-2", label: "2. About Young Achiever" },
  { id: "wka-sec-3", label: "3. Achievements" },
  { id: "wka-sec-4", label: "4. Talent Showcase" },
  { id: "wka-sec-5", label: "5. Media & Publications" },
  { id: "wka-sec-6", label: "6. Additional Info" },
  { id: "wka-sec-7", label: "7. Guardian Consent (Private)" },
  { id: "wka-sec-8", label: "8. SEO & Submission" },
] as const;

export function WkaProfileForm({
  categories,
  wkaCategoryId,
  wkaCategoryInDb,
  onSelectCategoryId,
  initialProfile,
  initialFieldValues = {},
  initialSections = [],
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory = [],
}: WkaProfileFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);

  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);

  const [profileId, setProfileId] = useState<string | null>(initialProfile?.id ?? null);
  const [approvedCategories, setApprovedCategories] = useState<string[]>(
    WKA_TALENT_CATEGORY_OPTIONS.filter((o) => o !== "Other")
  );

  // Section 1 — Basic Profile
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [popularName, setPopularName] = useState(
    typeof initialFieldValues.popular_name === "string" ? initialFieldValues.popular_name : ""
  );
  const [talentCategory, setTalentCategory] = useState(
    typeof initialFieldValues.talent_category === "string"
      ? initialFieldValues.talent_category
      : ""
  );
  const [customCategory, setCustomCategory] = useState(
    typeof initialFieldValues.custom_category === "string"
      ? initialFieldValues.custom_category
      : ""
  );
  const [tagline, setTagline] = useState(initialProfile?.tagline ?? "");
  const [birthYear, setBirthYear] = useState(
    initialFieldValues.birth_year ? String(initialFieldValues.birth_year) : ""
  );
  const [country, setCountry] = useState(initialProfile?.country ?? "India");
  const [state, setState] = useState(initialProfile?.state ?? "Maharashtra");
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [logoUrl, setLogoUrl] = useState(initialProfile?.logo_url ?? "");
  const [coverUrl, setCoverUrl] = useState(initialProfile?.cover_url ?? "");
  const [pendingLogo, setPendingLogo] = useState<{ file: File; previewUrl: string } | null>(null);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [pendingCover, setPendingCover] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadingPurpose, setUploadingPurpose] = useState<"logo" | "cover" | null>(null);

  // Section 2 — About Young Achiever
  const [shortIntro, setShortIntro] = useState(
    typeof initialFieldValues.short_intro === "string" && initialFieldValues.short_intro
      ? initialFieldValues.short_intro
      : initialProfile?.overview ?? ""
  );
  const [biography, setBiography] = useState(initialProfile?.description ?? "");
  const [areaOfExcellence, setAreaOfExcellence] = useState(
    typeof initialFieldValues.area_of_excellence === "string"
      ? initialFieldValues.area_of_excellence
      : ""
  );
  const [keySkillsText, setKeySkillsText] = useState(() => {
    const raw = initialFieldValues.key_skills;
    if (Array.isArray(raw)) return raw.map(String).join(", ");
    return typeof raw === "string" ? raw : "";
  });
  const [talentJourney, setTalentJourney] = useState(
    typeof initialFieldValues.talent_journey === "string" ? initialFieldValues.talent_journey : ""
  );
  const [futureAspirations, setFutureAspirations] = useState(
    typeof initialFieldValues.future_aspirations === "string"
      ? initialFieldValues.future_aspirations
      : ""
  );

  // Section 3, 4, 5 — Repeatable Entries
  const [achievements, setAchievements] = useState<WkaAchievementEntry[]>(
    () => sanitizeWkaAchievements(initialFieldValues.achievements_recognition).items
  );
  const [talentShowcase, setTalentShowcase] = useState<WkaTalentShowcaseEntry[]>(
    () => sanitizeWkaTalentShowcase(initialFieldValues.talent_showcase).items
  );
  const [mediaPublications, setMediaPublications] = useState<MediaPublicationEntry[]>(
    () => sanitizeMediaPublications(initialFieldValues.media_publications).items
  );

  // Section 6 — Additional Information
  const [additionalSections, setAdditionalSections] = useState<AdditionalInfoDraftSection[]>(() =>
    initialSections.map((s, idx) => {
      const meta = extractSectionMetadata(s);
      return {
        localId: s.id || `wka-sec-${idx}`,
        title: s.title,
        content: s.content,
        imageUrl: meta.imageUrl,
        link: meta.link,
      };
    })
  );

  // Section 7 — Parent / Guardian Consent (PRIVATE ONLY)
  const [guardianName, setGuardianName] = useState(
    typeof initialFieldValues.guardian_name === "string" ? initialFieldValues.guardian_name : ""
  );
  const [guardianRelationship, setGuardianRelationship] = useState(
    typeof initialFieldValues.guardian_relationship === "string"
      ? initialFieldValues.guardian_relationship
      : ""
  );
  const [guardianRelationshipOther, setGuardianRelationshipOther] = useState(
    typeof initialFieldValues.guardian_relationship_other === "string"
      ? initialFieldValues.guardian_relationship_other
      : ""
  );
  const [guardianEmail, setGuardianEmail] = useState(
    typeof initialFieldValues.guardian_email === "string" ? initialFieldValues.guardian_email : ""
  );
  const [guardianMobile, setGuardianMobile] = useState(
    typeof initialFieldValues.guardian_mobile === "string"
      ? initialFieldValues.guardian_mobile
      : ""
  );
  const [guardianProfileConsent, setGuardianProfileConsent] = useState(
    Boolean(
      initialFieldValues.guardian_profile_consent === true ||
        initialFieldValues.guardian_profile_consent === "true"
    )
  );
  const [guardianImageConsent, setGuardianImageConsent] = useState(
    Boolean(
      initialFieldValues.guardian_image_consent === true ||
        initialFieldValues.guardian_image_consent === "true"
    )
  );

  // Section 8 — SEO & Submission
  const [seoTitle, setSeoTitle] = useState(initialProfile?.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(initialProfile?.seo_description ?? "");
  const [keywordsText, setKeywordsText] = useState(() => {
    const rawKw = initialFieldValues.seo_keywords;
    if (Array.isArray(rawKw)) return rawKw.map(String).join(", ");
    return typeof rawKw === "string" ? rawKw : "";
  });
  const [slug, setSlug] = useState(initialProfile?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(initialProfile?.slug));
  const [declarationAccepted, setDeclarationAccepted] = useState(
    Boolean(
      initialFieldValues.declaration_accepted === true ||
        initialFieldValues.declaration_accepted === "true"
    )
  );

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const didMountRef = useRef(false);

  const birthYearOptions = useMemo(() => getWkaBirthYearOptions(), []);
  const archiveYearOptions = useMemo(() => getDescendingYearOptions(2000), []);
  const { isIndiaLocation, stateOptions, cityOptions, citiesLoading } = useLocationCityOptions({
    country,
    state,
    cityQuery: city,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/subcategories?categorySlug=wka")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { options?: string[] } | null) => {
        if (active && Array.isArray(json?.options) && json.options.length > 0) {
          setApprovedCategories(json.options);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const categoryDropdownOptions = useMemo(() => {
    const filtered = approvedCategories.filter((item) => item !== "Other");
    return [...filtered, "Other"];
  }, [approvedCategories]);

  useEffect(() => {
    if (!slugEdited && displayName.trim()) {
      setSlug(normalizeSlugSegment(displayName));
    }
  }, [displayName, slugEdited]);

  const buildPayload = useCallback(() => {
    const cleanKeywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const fieldValuesNormalized = normalizeWkaFieldValues(
      {
        popular_name: popularName,
        talent_category: talentCategory,
        custom_category: customCategory,
        approved_custom_category: initialFieldValues.approved_custom_category ?? "",
        birth_year: birthYear,
        short_intro: shortIntro,
        area_of_excellence: areaOfExcellence,
        key_skills: keySkillsText,
        talent_journey: talentJourney,
        future_aspirations: futureAspirations,
        achievements_recognition: achievements,
        talent_showcase: talentShowcase,
        media_publications: mediaPublications,
        guardian_name: guardianName,
        guardian_relationship: guardianRelationship,
        guardian_relationship_other: guardianRelationshipOther,
        guardian_email: guardianEmail,
        guardian_mobile: guardianMobile,
        guardian_profile_consent: guardianProfileConsent,
        guardian_image_consent: guardianImageConsent,
        seo_keywords: cleanKeywords,
        declaration_accepted: declarationAccepted,
      },
      { approvedCategoryLabels: approvedCategories }
    );

    const resolvedPrimaryRole =
      talentCategory === "Other"
        ? String(initialFieldValues.approved_custom_category || "Wonder Kid & Young Achiever")
        : talentCategory || areaOfExcellence;

    return {
      normalizedError: fieldValuesNormalized.error,
      body: {
        categoryId: wkaCategoryId,
        displayName,
        tagline,
        overview: shortIntro,
        description: biography,
        primaryIndustryOrRole: resolvedPrimaryRole,
        city,
        state,
        country,
        logoUrl,
        coverUrl,
        slug: normalizeSlugSegment(slug) || undefined,
        seoTitle: seoTitle || displayName,
        seoDescription: seoDescription || shortIntro.slice(0, 155),
        fieldValues: fieldValuesNormalized.fieldValues,
        sections: additionalSections
          .filter((s) => s.title.trim() || s.content.trim())
          .map((s, idx) => ({
            section_type: "custom",
            title: s.title.trim(),
            content: s.content.trim(),
            metadata_json: {
              imageUrl: s.imageUrl.trim(),
              link: s.link.trim(),
            },
            sort_order: idx,
            is_visible: true,
          })),
      },
    };
  }, [
    achievements,
    additionalSections,
    approvedCategories,
    areaOfExcellence,
    biography,
    birthYear,
    city,
    country,
    coverUrl,
    customCategory,
    declarationAccepted,
    displayName,
    futureAspirations,
    guardianEmail,
    guardianImageConsent,
    guardianMobile,
    guardianName,
    guardianProfileConsent,
    guardianRelationship,
    guardianRelationshipOther,
    initialFieldValues.approved_custom_category,
    keySkillsText,
    keywordsText,
    logoUrl,
    mediaPublications,
    popularName,
    seoDescription,
    seoTitle,
    shortIntro,
    slug,
    state,
    tagline,
    talentCategory,
    talentJourney,
    talentShowcase,
    wkaCategoryId,
  ]);

  async function uploadFileForProfile(
    pid: string,
    file: File,
    purpose: "logo" | "cover"
  ): Promise<string | null> {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("purpose", purpose);
    fd.append("profileId", pid);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const parsed = await parseFormApiResponse(res);
    if (!parsed.ok || typeof parsed.data.publicUrl !== "string") {
      throw new Error(parsed.message || `Failed to upload ${purpose} image.`);
    }
    return parsed.data.publicUrl;
  }

  const saveDraft = useCallback(
    async (silent = false): Promise<string | null> => {
      if (!canEdit) return profileId;
      if (!wkaCategoryInDb) {
        if (!silent) {
          setErrorMsg("WKA database category migration has not been applied yet.");
        }
        return null;
      }

      if (!displayName.trim() || displayName.trim().length < 2) {
        if (!silent) setErrorMsg("Full Name is required before saving.");
        return null;
      }

      const built = buildPayload();
      if (built.normalizedError) {
        if (!silent) setErrorMsg(built.normalizedError);
        return null;
      }

      if (!silent) {
        setSaving(true);
        setErrorMsg(null);
        setSuccessMsg(null);
      }

      try {
        let currentId = profileId;
        if (!currentId) {
          const createRes = await fetch("/api/profiles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(built.body),
          });
          const created = await parseFormApiResponse(createRes);
          if (!created.ok) {
            if (!silent) setErrorMsg(created.message);
            return null;
          }
          const createdProfile = created.data.profile as Profile | undefined;
          currentId = createdProfile?.id ?? null;
          if (!currentId) return null;
          setProfileId(currentId);
          if (createdProfile?.slug && !slugEdited) {
            setSlug(createdProfile.slug);
          }

          let nextLogo = built.body.logoUrl;
          let nextCover = built.body.coverUrl;
          if (pendingLogo) {
            const uploadedLogo = await uploadFileForProfile(currentId, pendingLogo.file, "logo");
            if (uploadedLogo) {
              nextLogo = uploadedLogo;
              setLogoUrl(uploadedLogo);
              setPendingLogo(null);
            }
          }
          if (pendingCover) {
            const uploadedCover = await uploadFileForProfile(currentId, pendingCover.file, "cover");
            if (uploadedCover) {
              nextCover = uploadedCover;
              setCoverUrl(uploadedCover);
              setPendingCover(null);
            }
          }
          if (nextLogo !== built.body.logoUrl || nextCover !== built.body.coverUrl) {
            await fetch(`/api/profiles/${currentId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...built.body,
                logoUrl: nextLogo,
                coverUrl: nextCover,
              }),
            });
          }

          if (!silent) {
            setSuccessMsg("WKA draft created.");
            router.replace(`/dashboard/profiles/${currentId}/edit`);
          }
          return currentId;
        }

        const patchRes = await fetch(`/api/profiles/${currentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(built.body),
        });
        const patched = await parseFormApiResponse(patchRes);
        if (!patched.ok) {
          if (!silent) setErrorMsg(patched.message);
          return null;
        }
        setAutosaveLabel(
          `Saved at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        );
        if (!silent) setSuccessMsg("WKA draft saved cleanly.");
        return currentId;
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : "Error saving draft.");
        }
        return null;
      } finally {
        if (!silent) setSaving(false);
      }
    },
    [
      buildPayload,
      canEdit,
      displayName,
      pendingCover,
      pendingLogo,
      profileId,
      router,
      slugEdited,
      wkaCategoryInDb,
    ]
  );

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!profileId || !canEdit || initialProfile?.editorial_status === "approved") return;
    const timer = setTimeout(() => {
      void saveDraft(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [profileId, canEdit, initialProfile?.editorial_status, saveDraft]);

  async function ensureProfileId(): Promise<string | null> {
    if (profileId) return profileId;
    return saveDraft(false);
  }

  async function processPrimaryMediaUpload(file: File, purpose: "logo" | "cover") {
    const fileErr = validateProfileImageFile(file);
    if (fileErr) {
      setErrorMsg(fileErr);
      return;
    }

    setErrorMsg(null);
    if (!profileId) {
      const previewUrl = URL.createObjectURL(file);
      if (purpose === "logo") {
        setPendingLogo((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return { file, previewUrl };
        });
      } else {
        setPendingCover((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return { file, previewUrl };
        });
      }
      setSuccessMsg(
        `${purpose === "logo" ? "Cropped profile photo" : "Cover image"} staged and will upload when you save.`
      );
      return;
    }

    setUploadingPurpose(purpose);
    try {
      const uploadedUrl = await uploadFileForProfile(profileId, file, purpose);
      if (uploadedUrl) {
        if (purpose === "logo") setLogoUrl(uploadedUrl);
        else setCoverUrl(uploadedUrl);
        setSuccessMsg(`${purpose === "logo" ? "Cropped profile photo" : "Cover image"} uploaded.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingPurpose(null);
    }
  }

  async function handlePrimaryMediaPick(
    file: File | undefined,
    purpose: "logo" | "cover"
  ) {
    if (!file || !canEdit) return;
    if (purpose === "logo") {
      const rawErr = validateRawProfileImageFile(file);
      if (rawErr) {
        setErrorMsg(rawErr);
        return;
      }
      setLogoCropFile(file);
      return;
    }
    await processPrimaryMediaUpload(file, purpose);
  }

  async function handlePreview() {
    setPreviewing(true);
    try {
      const savedId = await saveDraft(false);
      if (savedId) {
        router.push(`/dashboard/profiles/${savedId}/preview`);
      }
    } finally {
      setPreviewing(false);
    }
  }

  async function handleSubmitForReview() {
    setErrorMsg(null);
    setSuccessMsg(null);

    const built = buildPayload();
    if (built.normalizedError) {
      setErrorMsg(built.normalizedError);
      return;
    }

    const validation = validateWkaSubmission({
      displayName,
      tagline,
      overview: shortIntro,
      description: biography,
      city,
      state,
      country,
      logoUrl: pendingLogo ? pendingLogo.previewUrl : logoUrl,
      slug: normalizeSlugSegment(slug),
      fieldValues: built.body.fieldValues,
      sections: built.body.sections,
    });

    if (!validation.ok) {
      setErrorMsg(validation.errors[0]);
      return;
    }

    const savedId = await saveDraft(false);
    if (!savedId) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/profiles/${savedId}/submit`, { method: "POST" });
      const parsed = await parseFormApiResponse(res);
      if (!parsed.ok) {
        setErrorMsg(parsed.message || "Submission failed validation.");
        return;
      }
      setSuccessMsg("WKA profile submitted for Admin editorial review!");
      router.push("/dashboard/profiles");
      router.refresh();
    } catch {
      setErrorMsg("Network error submitting profile.");
    } finally {
      setSubmitting(false);
    }
  }

  const effectiveLogoSrc = pendingLogo?.previewUrl || logoUrl;
  const effectiveCoverSrc = pendingCover?.previewUrl || coverUrl;

  return (
    <div className="space-y-6">
      <CreatorFormHeader
        title={isEditing ? `Edit WKA: ${initialProfile?.display_name}` : "Create WKA Profile"}
        subtitle="WKA – Wonder Kids & Young Achievers · Dedicated registration with mandatory private guardian consent."
        categories={categories}
        selectedCategoryId={wkaCategoryId}
        isEditing={isEditing}
        initialProfile={initialProfile}
        profileId={profileId}
        canEdit={canEdit}
        saving={saving}
        submitting={submitting}
        previewing={previewing}
        autosaveLabel={autosaveLabel}
        categoryPendingMigration={!wkaCategoryInDb}
        editStatus={editStatus}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
        correctionNotes={correctionNotes}
        onSelectCategoryId={onSelectCategoryId}
        onSaveDraft={() => void saveDraft(false)}
        onPreview={() => void handlePreview()}
        onSubmitForReview={() => void handleSubmitForReview()}
        sectionLinks={SECTION_LINKS}
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {successMsg}
        </div>
      )}

      {/* Section 1 – Basic Profile */}
      <Card id="wka-sec-1" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <Trophy className="h-4 w-4 text-emerald-600" />
            Section 1 – Basic Profile
          </CardTitle>
          <CardDescription>
            Young achiever identity, talent category, birth year, location, and profile images.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wkaFullName">
                Full Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaFullName"
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Young achiever full name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wkaPopularName">Popular Name (Optional)</Label>
              <Input
                id="wkaPopularName"
                disabled={!canEdit}
                value={popularName}
                onChange={(e) => setPopularName(e.target.value)}
                placeholder="Optional nickname or widely known prodigy name"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label>
                Talent / Achievement Category <span className="text-red-500">*</span>
              </Label>
              <SearchableCombobox
                value={talentCategory}
                onChange={setTalentCategory}
                options={categoryDropdownOptions}
                disabled={!canEdit}
                allowManual={false}
                placeholder="Search talent category..."
                emptyMessage="No matching category."
              />
              {talentCategory === "Other" && (
                <div className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <Label htmlFor="wkaSpecifyCategory" className="text-xs font-semibold text-amber-950">
                    Specify Category <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="wkaSpecifyCategory"
                    disabled={!canEdit}
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Specify talent category"
                    className="bg-white"
                  />
                  <p className="text-[11px] text-amber-900">
                    Requires Administrator approval before appearing publicly.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wkaHeadline">
                Profile Headline <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaHeadline"
                disabled={!canEdit}
                value={tagline}
                maxLength={220}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g., International Chess Prodigy & Junior Olympiad Gold Medalist"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wkaBirthYear">
                Birth Year <span className="text-red-500">*</span>
              </Label>
              <select
                id="wkaBirthYear"
                disabled={!canEdit}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Select birth year</option>
                {birthYearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="wkaCountry">
                Country <span className="text-red-500">*</span>
              </Label>
              <select
                id="wkaCountry"
                disabled={!canEdit}
                value={country}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  setCountry(nextCountry);
                  if (nextCountry === "India" && !state) setState("Maharashtra");
                  setCity("");
                }}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wkaState">
                State <span className="text-red-500">*</span>
              </Label>
              {isIndiaLocation ? (
                <select
                  id="wkaState"
                  disabled={!canEdit}
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value);
                    setCity("");
                  }}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="wkaState"
                  disabled={!canEdit}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="State / Province"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label>
                City <span className="text-red-500">*</span>
              </Label>
              {isIndiaLocation ? (
                <SearchableCombobox
                  value={city}
                  onChange={setCity}
                  options={cityOptions}
                  disabled={!canEdit}
                  loading={citiesLoading}
                  allowManual
                  placeholder="Search or enter city..."
                />
              ) : (
                <Input
                  disabled={!canEdit}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                />
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <Label>
                Profile Photo <span className="text-red-500">*</span>
              </Label>
              <div className="flex items-center gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {effectiveLogoSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={effectiveLogoSrc}
                      alt="WKA profile photo"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-slate-400" />
                  )}
                </div>
                <div className="flex flex-1 flex-wrap gap-2">
                  <Input
                    disabled={!canEdit}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... or upload"
                    className="min-w-[140px] flex-1 bg-white"
                  />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handlePrimaryMediaPick(e.target.files?.[0], "logo");
                      e.target.value = "";
                    }}
                  />
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(uploadingPurpose)}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      {uploadingPurpose === "logo" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      Upload
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <Label>Cover Image (Optional)</Label>
              <CoverBannerInstructions compact />
              <div className="flex flex-wrap gap-2">
                <Input
                  disabled={!canEdit}
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="https://... or upload"
                  className="min-w-[140px] flex-1 bg-white"
                />
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handlePrimaryMediaPick(e.target.files?.[0], "cover");
                    e.target.value = "";
                  }}
                />
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(uploadingPurpose)}
                    onClick={() => coverInputRef.current?.click()}
                  >
                    {uploadingPurpose === "cover" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Upload Cover
                  </Button>
                )}
              </div>
              {effectiveCoverSrc && (
                <p className="text-[11px] text-emerald-700">Cover banner ready</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2 – About Young Achiever */}
      <Card id="wka-sec-2" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            Section 2 – About Young Achiever
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="wkaShortIntro">
              Short Introduction <span className="text-red-500">*</span>
            </Label>
            <Textarea
              id="wkaShortIntro"
              rows={2}
              disabled={!canEdit}
              value={shortIntro}
              maxLength={1200}
              onChange={(e) => setShortIntro(e.target.value)}
              placeholder="Concise introduction celebrating core talent and milestone..."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wkaBiography">
              Biography <span className="text-red-500">*</span>
            </Label>
            <Textarea
              id="wkaBiography"
              rows={5}
              disabled={!canEdit}
              value={biography}
              maxLength={15000}
              onChange={(e) => setBiography(e.target.value)}
              placeholder="Detailed factual story of the young achiever's background, milestones, and recognition..."
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wkaAreaExcellence">
                Area of Excellence <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaAreaExcellence"
                disabled={!canEdit}
                value={areaOfExcellence}
                onChange={(e) => setAreaOfExcellence(e.target.value)}
                placeholder="e.g., Mental Arithmetic, Junior Robotics, Classical Flute"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wkaKeySkills">Key Skills / Talent (Optional, comma-separated)</Label>
              <Input
                id="wkaKeySkills"
                disabled={!canEdit}
                value={keySkillsText}
                onChange={(e) => setKeySkillsText(e.target.value)}
                placeholder="e.g., Rapid Calculation, Chess Tactics, Python"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wkaJourney">Talent Journey (Optional)</Label>
            <Textarea
              id="wkaJourney"
              rows={3}
              disabled={!canEdit}
              value={talentJourney}
              maxLength={6000}
              onChange={(e) => setTalentJourney(e.target.value)}
              placeholder="How the talent started and developed over time..."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wkaAspirations">Future Aspirations (Optional)</Label>
            <Textarea
              id="wkaAspirations"
              rows={2}
              disabled={!canEdit}
              value={futureAspirations}
              maxLength={3000}
              onChange={(e) => setFutureAspirations(e.target.value)}
              placeholder="Upcoming academic, creative, athletic, or innovation goals..."
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 3 – Achievements & Recognition (Repeatable) */}
      <Card id="wka-sec-3" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Award className="h-4 w-4 text-emerald-600" />
              Section 3 – Achievements &amp; Recognition (Repeatable)
            </CardTitle>
            <CardDescription>
              Competitions, national/world records, ranks, medals, and award certificates.
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setAchievements((prev) => [
                  ...prev,
                  {
                    title: "",
                    competitionName: "",
                    organization: "",
                    year: "",
                    rankOrResult: "",
                    description: "",
                    imageUrl: "",
                    link: "",
                  },
                ])
              }
            >
              <Plus className="h-4 w-4" /> Add More
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {achievements.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No achievements added yet.
            </p>
          ) : (
            achievements.map((item, idx) => (
              <div
                key={`wka-ach-${idx}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-800">
                    Achievement #{idx + 1}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setAchievements((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" /> Delete
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-xs">
                      Achievement Title <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      disabled={!canEdit}
                      value={item.title}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                        )
                      }
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Achievement Year (Optional)</Label>
                    <select
                      disabled={!canEdit}
                      value={item.year}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, year: e.target.value } : row))
                        )
                      }
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="">Select year</option>
                      {archiveYearOptions.map((y) => (
                        <option key={y} value={String(y)}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Competition / Event Name</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.competitionName}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, competitionName: e.target.value } : row
                          )
                        )
                      }
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Recognizing Organization</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.organization}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, organization: e.target.value } : row
                          )
                        )
                      }
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Rank / Result / Record</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.rankOrResult}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, rankOrResult: e.target.value } : row
                          )
                        )
                      }
                      placeholder="e.g., Gold Medal / World Record"
                      className="bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Achievement Description (Optional)</Label>
                  <Textarea
                    rows={2}
                    disabled={!canEdit}
                    value={item.description}
                    onChange={(e) =>
                      setAchievements((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    className="bg-white"
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <SectionImagePicker
                    label="Award / Certificate Image"
                    value={item.imageUrl}
                    disabled={!canEdit}
                    onChange={(nextUrl) =>
                      setAchievements((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, imageUrl: nextUrl } : row))
                      )
                    }
                    onEnsureProfileId={ensureProfileId}
                  />
                  <div className="space-y-1.5">
                    <Label className="text-xs">Official Reference Link (Optional)</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.link}
                      onChange={(e) =>
                        setAchievements((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, link: e.target.value } : row))
                        )
                      }
                      placeholder="https://..."
                      className="bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Section 4 – Talent Showcase (Repeatable) */}
      <Card id="wka-sec-4" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Trophy className="h-4 w-4 text-emerald-600" />
              Section 4 – Talent Showcase (Repeatable)
            </CardTitle>
            <CardDescription>
              Paintings, innovations, medals, trophies, scientific projects, or record certificates.
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setTalentShowcase((prev) => [
                  ...prev,
                  { title: "", description: "", imageUrl: "", link: "" },
                ])
              }
            >
              <Plus className="h-4 w-4" /> Add More
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {talentShowcase.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No showcase works added yet.
            </p>
          ) : (
            talentShowcase.map((item, idx) => (
              <div
                key={`wka-ts-${idx}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-800">
                    Talent / Work #{idx + 1}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setTalentShowcase((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" /> Delete
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Talent / Work Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    disabled={!canEdit}
                    value={item.title}
                    onChange={(e) =>
                      setTalentShowcase((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                      )
                    }
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Description (Optional)</Label>
                  <Textarea
                    rows={2}
                    disabled={!canEdit}
                    value={item.description}
                    onChange={(e) =>
                      setTalentShowcase((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    className="bg-white"
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <SectionImagePicker
                    label="Work / Talent Image"
                    value={item.imageUrl}
                    disabled={!canEdit}
                    onChange={(nextUrl) =>
                      setTalentShowcase((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, imageUrl: nextUrl } : row))
                      )
                    }
                    onEnsureProfileId={ensureProfileId}
                  />
                  <div className="space-y-1.5">
                    <Label className="text-xs">Reference Link (Optional)</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.link}
                      onChange={(e) =>
                        setTalentShowcase((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, link: e.target.value } : row))
                        )
                      }
                      placeholder="https://..."
                      className="bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Section 5 – Media & Publications (Repeatable) */}
      <Card id="wka-sec-5" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Newspaper className="h-4 w-4 text-emerald-600" />
              Section 5 – Media &amp; Publications (Repeatable)
            </CardTitle>
            <CardDescription>
              Newspaper mentions, press stories, school magazines, or book features (no video links).
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setMediaPublications((prev) => [
                  ...prev,
                  { title: "", publisher: "", year: "", imageUrl: "", link: "" },
                ])
              }
            >
              <Plus className="h-4 w-4" /> Add More
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {mediaPublications.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No media or publication entries added yet.
            </p>
          ) : (
            mediaPublications.map((item, idx) => (
              <div
                key={`wka-med-${idx}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-800">
                    Media / Publication #{idx + 1}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setMediaPublications((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" /> Delete
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-xs">
                      Media / Publication Title <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      disabled={!canEdit}
                      value={item.title}
                      onChange={(e) =>
                        setMediaPublications((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                        )
                      }
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Publication Year (Optional)</Label>
                    <select
                      disabled={!canEdit}
                      value={item.year}
                      onChange={(e) =>
                        setMediaPublications((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, year: e.target.value } : row))
                        )
                      }
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="">Select year</option>
                      {archiveYearOptions.map((y) => (
                        <option key={y} value={String(y)}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Publisher / Media Name (Optional)</Label>
                  <Input
                    disabled={!canEdit}
                    value={item.publisher}
                    onChange={(e) =>
                      setMediaPublications((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, publisher: e.target.value } : row
                        )
                      )
                    }
                    className="bg-white"
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <SectionImagePicker
                    label="Publication Image"
                    value={item.imageUrl}
                    disabled={!canEdit}
                    onChange={(nextUrl) =>
                      setMediaPublications((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, imageUrl: nextUrl } : row))
                      )
                    }
                    onEnsureProfileId={ensureProfileId}
                  />
                  <div className="space-y-1.5">
                    <Label className="text-xs">Article / Reference Link (Optional)</Label>
                    <Input
                      disabled={!canEdit}
                      value={item.link}
                      onChange={(e) =>
                        setMediaPublications((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, link: e.target.value } : row))
                        )
                      }
                      placeholder="https://..."
                      className="bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Section 6 – Additional Information */}
      <AdditionalInfoSectionsCard
        id="wka-sec-6"
        sectionNumber={6}
        sections={additionalSections}
        canEdit={canEdit}
        onChange={setAdditionalSections}
        onEnsureProfileId={ensureProfileId}
      />

      {/* Section 7 – Parent / Guardian Consent (PRIVATE) */}
      <Card id="wka-sec-7" className="scroll-mt-24 border-amber-300 bg-amber-50/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <Lock className="h-4 w-4 text-amber-700" />
            Section 7 – Parent / Guardian Consent (Private &amp; Mandatory)
          </CardTitle>
          <CardDescription className="text-amber-950">
            Strictly confidential — only visible to you and authorized BizNexpedia Administrators. Never displayed on the public profile or exposed in metadata/search.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-white p-3 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Protected by database row-level security (<code className="font-mono">is_public = false</code>). Guardian contact details are used solely for editorial consent verification.
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wkaGuardianName">
                Parent / Guardian Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaGuardianName"
                disabled={!canEdit}
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="Full legal name of parent or guardian"
                className="bg-white"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wkaGuardianRel">
                Relationship <span className="text-red-500">*</span>
              </Label>
              <select
                id="wkaGuardianRel"
                disabled={!canEdit}
                value={guardianRelationship}
                onChange={(e) => setGuardianRelationship(e.target.value)}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Select relationship</option>
                {WKA_GUARDIAN_RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {guardianRelationship === "Other" && (
            <div className="space-y-1.5">
              <Label htmlFor="wkaGuardianRelOther">
                Specify Relationship <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaGuardianRelOther"
                disabled={!canEdit}
                value={guardianRelationshipOther}
                onChange={(e) => setGuardianRelationshipOther(e.target.value)}
                placeholder="Specify legal relationship to young achiever"
                className="bg-white"
              />
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wkaGuardianEmail">
                Email Address (Private) <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaGuardianEmail"
                type="email"
                disabled={!canEdit}
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                placeholder="parent@example.com"
                className="bg-white"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wkaGuardianMobile">
                Mobile Number (Private) <span className="text-red-500">*</span>
              </Label>
              <Input
                id="wkaGuardianMobile"
                type="tel"
                disabled={!canEdit}
                value={guardianMobile}
                onChange={(e) => setGuardianMobile(e.target.value)}
                placeholder="+91 9876543210"
                className="bg-white"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-white p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={guardianProfileConsent}
                onChange={(e) => setGuardianProfileConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
              />
              <span>
                <strong className="text-navy-900">
                  Profile Publication Consent <span className="text-red-500">*</span>:
                </strong>{" "}
                {WKA_PROFILE_CONSENT_LABEL}
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-white p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={guardianImageConsent}
                onChange={(e) => setGuardianImageConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
              />
              <span>
                <strong className="text-navy-900">
                  Image Publication Consent <span className="text-red-500">*</span>:
                </strong>{" "}
                {WKA_IMAGE_CONSENT_LABEL}
              </span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Section 8 – SEO & Submission */}
      <CreatorSeoSubmissionCard
        id="wka-sec-8"
        sectionNumber={8}
        seoTitle={seoTitle}
        seoDescription={seoDescription}
        keywordsText={keywordsText}
        slug={slug}
        slugEdited={slugEdited}
        displayName={displayName}
        declarationAccepted={declarationAccepted}
        declarationText={WKA_DECLARATION_TEXT}
        canEdit={canEdit}
        saving={saving}
        submitting={submitting}
        profileId={profileId}
        onChangeSeoTitle={setSeoTitle}
        onChangeSeoDescription={setSeoDescription}
        onChangeKeywordsText={setKeywordsText}
        onChangeSlug={(nextSlug, markEdited) => {
          setSlug(nextSlug);
          if (markEdited) setSlugEdited(true);
        }}
        onToggleDeclaration={setDeclarationAccepted}
        onSaveDraft={() => void saveDraft(false)}
        onSubmitForReview={() => void handleSubmitForReview()}
      />

      <ProfileImageCropModal
        open={Boolean(logoCropFile)}
        file={logoCropFile}
        cropShape="rounded-square"
        title="Crop Profile Photo"
        description="Reposition and zoom your photo to fit your WKA profile frame."
        onCancel={() => setLogoCropFile(null)}
        onApply={(croppedFile) => {
          setLogoCropFile(null);
          void processPrimaryMediaUpload(croppedFile, "logo");
        }}
      />
    </div>
  );
}
