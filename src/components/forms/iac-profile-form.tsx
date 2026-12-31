"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  Briefcase,
  Globe,
  ImageIcon,
  Loader2,
  Newspaper,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import { SUPPORTED_COUNTRIES } from "@/lib/india/locations";
import {
  IAC_DECLARATION_TEXT,
  IAC_PROFESSIONAL_CATEGORY_OPTIONS,
  normalizeIacFieldValues,
  sanitizeIacAchievements,
  sanitizeIacFeaturedWork,
  sanitizeIacProfessionalLinks,
  validateIacSubmission,
} from "@/lib/profiles/iac";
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
  IacAchievementEntry,
  IacFeaturedWorkEntry,
  IacProfessionalLinks,
  MediaPublicationEntry,
  Profile,
  ProfileEditRequestRecord,
  ProfileSection,
} from "@/types/database";

interface IacProfileFormProps {
  categories: Category[];
  iacCategoryId: string;
  iacCategoryInDb: boolean;
  onSelectCategoryId: (nextCategoryId: string) => void;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  initialSections?: ProfileSection[];
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
}

const SECTION_LINKS = [
  { id: "iac-sec-1", label: "1. Basic Profile" },
  { id: "iac-sec-2", label: "2. About Profile" },
  { id: "iac-sec-3", label: "3. Featured Work" },
  { id: "iac-sec-4", label: "4. Achievements" },
  { id: "iac-sec-5", label: "5. Media & Publications" },
  { id: "iac-sec-6", label: "6. Professional Links" },
  { id: "iac-sec-7", label: "7. Additional Info" },
  { id: "iac-sec-8", label: "8. SEO & Submission" },
] as const;

export function IacProfileForm({
  categories,
  iacCategoryId,
  iacCategoryInDb,
  onSelectCategoryId,
  initialProfile,
  initialFieldValues = {},
  initialSections = [],
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory = [],
}: IacProfileFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);

  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);

  const initialLinks = useMemo(
    () => sanitizeIacProfessionalLinks(initialFieldValues.professional_links).links,
    [initialFieldValues.professional_links]
  );

  const [profileId, setProfileId] = useState<string | null>(initialProfile?.id ?? null);
  const [approvedCategories, setApprovedCategories] = useState<string[]>(
    IAC_PROFESSIONAL_CATEGORY_OPTIONS.filter((o) => o !== "Other")
  );

  // Section 1 — Basic Profile
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [popularName, setPopularName] = useState(
    typeof initialFieldValues.popular_name === "string" ? initialFieldValues.popular_name : ""
  );
  const [professionalCategory, setProfessionalCategory] = useState(
    typeof initialFieldValues.professional_category === "string"
      ? initialFieldValues.professional_category
      : ""
  );
  const [customCategory, setCustomCategory] = useState(
    typeof initialFieldValues.custom_category === "string"
      ? initialFieldValues.custom_category
      : ""
  );
  const [tagline, setTagline] = useState(initialProfile?.tagline ?? "");
  const [country, setCountry] = useState(initialProfile?.country ?? "India");
  const [state, setState] = useState(initialProfile?.state ?? "Maharashtra");
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [logoUrl, setLogoUrl] = useState(initialProfile?.logo_url ?? "");
  const [coverUrl, setCoverUrl] = useState(initialProfile?.cover_url ?? "");
  const [pendingLogo, setPendingLogo] = useState<{ file: File; previewUrl: string } | null>(null);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [pendingCover, setPendingCover] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadingPurpose, setUploadingPurpose] = useState<"logo" | "cover" | null>(null);

  // Section 2 — About Profile
  const [shortIntro, setShortIntro] = useState(
    typeof initialFieldValues.short_intro === "string" && initialFieldValues.short_intro
      ? initialFieldValues.short_intro
      : initialProfile?.overview ?? ""
  );
  const [professionalBiography, setProfessionalBiography] = useState(
    initialProfile?.description ?? ""
  );
  const [areaOfExpertise, setAreaOfExpertise] = useState(
    typeof initialFieldValues.area_of_expertise === "string"
      ? initialFieldValues.area_of_expertise
      : ""
  );
  const [knownFor, setKnownFor] = useState(
    typeof initialFieldValues.known_for === "string" ? initialFieldValues.known_for : ""
  );
  const [professionalJourney, setProfessionalJourney] = useState(
    typeof initialFieldValues.professional_journey === "string"
      ? initialFieldValues.professional_journey
      : ""
  );

  // Section 3, 4, 5 — Repeatable Entries
  const [featuredWork, setFeaturedWork] = useState<IacFeaturedWorkEntry[]>(
    () => sanitizeIacFeaturedWork(initialFieldValues.featured_work).items
  );
  const [achievements, setAchievements] = useState<IacAchievementEntry[]>(
    () => sanitizeIacAchievements(initialFieldValues.achievements_recognition).items
  );
  const [mediaPublications, setMediaPublications] = useState<MediaPublicationEntry[]>(
    () => sanitizeMediaPublications(initialFieldValues.media_publications).items
  );

  // Section 6 — Professional Links
  const [links, setLinks] = useState<IacProfessionalLinks>({
    website: initialLinks.website ?? initialProfile?.website_url ?? "",
    instagram: initialLinks.instagram ?? initialProfile?.social_links?.instagram ?? "",
    facebook: initialLinks.facebook ?? initialProfile?.social_links?.facebook ?? "",
    linkedin: initialLinks.linkedin ?? initialProfile?.social_links?.linkedin ?? "",
    youtubeChannel: initialLinks.youtubeChannel ?? initialProfile?.social_links?.youtube ?? "",
    otherLink: initialLinks.otherLink ?? "",
  });

  // Section 7 — Additional Information
  const [additionalSections, setAdditionalSections] = useState<AdditionalInfoDraftSection[]>(() =>
    initialSections.map((s, idx) => {
      const meta = extractSectionMetadata(s);
      return {
        localId: s.id || `iac-sec-${idx}`,
        title: s.title,
        content: s.content,
        imageUrl: meta.imageUrl,
        link: meta.link,
      };
    })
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

  const yearOptions = useMemo(() => getDescendingYearOptions(1940), []);
  const { isIndiaLocation, stateOptions, cityOptions, citiesLoading } = useLocationCityOptions({
    country,
    state,
    cityQuery: city,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/subcategories?categorySlug=iac")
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

    const fieldValuesNormalized = normalizeIacFieldValues(
      {
        popular_name: popularName,
        professional_category: professionalCategory,
        custom_category: customCategory,
        approved_custom_category: initialFieldValues.approved_custom_category ?? "",
        short_intro: shortIntro,
        area_of_expertise: areaOfExpertise,
        known_for: knownFor,
        professional_journey: professionalJourney,
        featured_work: featuredWork,
        achievements_recognition: achievements,
        media_publications: mediaPublications,
        professional_links: links,
        seo_keywords: cleanKeywords,
        declaration_accepted: declarationAccepted,
      },
      { approvedCategoryLabels: approvedCategories }
    );

    const resolvedPrimaryRole =
      professionalCategory === "Other"
        ? String(initialFieldValues.approved_custom_category || "Influencer, Artist & Celebrity")
        : professionalCategory || areaOfExpertise;

    return {
      normalizedError: fieldValuesNormalized.error,
      body: {
        categoryId: iacCategoryId,
        displayName,
        tagline,
        overview: shortIntro,
        description: professionalBiography,
        primaryIndustryOrRole: resolvedPrimaryRole,
        city,
        state,
        country,
        websiteUrl: links.website ?? "",
        socialLinks: {
          instagram: links.instagram ?? "",
          facebook: links.facebook ?? "",
          linkedin: links.linkedin ?? "",
          youtube: links.youtubeChannel ?? "",
        },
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
    areaOfExpertise,
    city,
    country,
    coverUrl,
    customCategory,
    declarationAccepted,
    displayName,
    featuredWork,
    iacCategoryId,
    initialFieldValues.approved_custom_category,
    keywordsText,
    knownFor,
    links,
    logoUrl,
    mediaPublications,
    popularName,
    professionalBiography,
    professionalCategory,
    professionalJourney,
    seoDescription,
    seoTitle,
    shortIntro,
    slug,
    state,
    tagline,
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
      if (!iacCategoryInDb) {
        if (!silent) {
          setErrorMsg("IAC database category migration has not been applied yet.");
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
            setSuccessMsg("IAC draft created.");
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
        setAutosaveLabel(`Saved at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
        if (!silent) setSuccessMsg("IAC draft saved cleanly.");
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
      iacCategoryInDb,
      pendingCover,
      pendingLogo,
      profileId,
      router,
      slugEdited,
    ]
  );

  // Automatic draft autosave for persisted drafts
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

    const validation = validateIacSubmission({
      displayName,
      tagline,
      overview: shortIntro,
      description: professionalBiography,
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
      setSuccessMsg("IAC profile submitted for Admin editorial review!");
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
        title={isEditing ? `Edit IAC: ${initialProfile?.display_name}` : "Create IAC Profile"}
        subtitle="IAC – Influencers, Artists & Celebrities · Free registration with Admin editorial review."
        categories={categories}
        selectedCategoryId={iacCategoryId}
        isEditing={isEditing}
        initialProfile={initialProfile}
        profileId={profileId}
        canEdit={canEdit}
        saving={saving}
        submitting={submitting}
        previewing={previewing}
        autosaveLabel={autosaveLabel}
        categoryPendingMigration={!iacCategoryInDb}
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
      <Card id="iac-sec-1" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <UserCheck className="h-4 w-4 text-royal-600" />
            Section 1 – Basic Profile
          </CardTitle>
          <CardDescription>
            Core public identity, searchable professional category, location, and photographs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="iacFullName">
                Full Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="iacFullName"
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Official full name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iacPopularName">Popular / Professional Name (Optional)</Label>
              <Input
                id="iacPopularName"
                disabled={!canEdit}
                value={popularName}
                onChange={(e) => setPopularName(e.target.value)}
                placeholder="Stage name, creator handle, or known title"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>
                Professional Category <span className="text-red-500">*</span>
              </Label>
              <SearchableCombobox
                value={professionalCategory}
                onChange={setProfessionalCategory}
                options={categoryDropdownOptions}
                disabled={!canEdit}
                allowManual={false}
                placeholder="Search and select category..."
                emptyMessage="No matching active category."
              />
              {professionalCategory === "Other" && (
                <div className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <Label htmlFor="iacSpecifyCategory" className="text-xs font-semibold text-amber-950">
                    Specify Category <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="iacSpecifyCategory"
                    disabled={!canEdit}
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Enter custom professional category"
                    className="bg-white"
                  />
                  <p className="text-[11px] text-amber-900">
                    Submitted for Administrator approval. Unapproved custom categories are never auto-published.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="iacHeadline">
                Profile Headline <span className="text-red-500">*</span>
              </Label>
              <Input
                id="iacHeadline"
                disabled={!canEdit}
                value={tagline}
                maxLength={220}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g.,Playback Singer & Classical Stage Performer"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="iacCountry">
                Country <span className="text-red-500">*</span>
              </Label>
              <select
                id="iacCountry"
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
              <Label htmlFor="iacState">
                State <span className="text-red-500">*</span>
              </Label>
              {isIndiaLocation ? (
                <select
                  id="iacState"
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
                  id="iacState"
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

          {/* Profile Photo (Required) & Cover Image (Optional) */}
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
                      alt="IAC profile photo"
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

      {/* Section 2 – About Profile */}
      <Card id="iac-sec-2" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <Sparkles className="h-4 w-4 text-royal-600" />
            Section 2 – About Profile
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="iacShortIntro">
              Short Introduction <span className="text-red-500">*</span>
            </Label>
            <Textarea
              id="iacShortIntro"
              rows={2}
              disabled={!canEdit}
              value={shortIntro}
              maxLength={1200}
              onChange={(e) => setShortIntro(e.target.value)}
              placeholder="Concise 1–3 sentence encyclopedia summary..."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="iacBiography">
              Professional Biography <span className="text-red-500">*</span>
            </Label>
            <Textarea
              id="iacBiography"
              rows={5}
              disabled={!canEdit}
              value={professionalBiography}
              maxLength={15000}
              onChange={(e) => setProfessionalBiography(e.target.value)}
              placeholder="Detailed factual biography covering artistic identity, major career works, and public recognition..."
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="iacExpertise">
                Area of Expertise <span className="text-red-500">*</span>
              </Label>
              <Input
                id="iacExpertise"
                disabled={!canEdit}
                value={areaOfExpertise}
                onChange={(e) => setAreaOfExpertise(e.target.value)}
                placeholder="e.g., Film Acting, Bridal Makeup Artistry, Electronic Dance Music"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iacKnownFor">Known For (Optional)</Label>
              <Input
                id="iacKnownFor"
                disabled={!canEdit}
                value={knownFor}
                onChange={(e) => setKnownFor(e.target.value)}
                placeholder="e.g., Signature films, viral choreography, Guinness World Record title"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="iacJourney">Professional Journey (Optional)</Label>
            <Textarea
              id="iacJourney"
              rows={4}
              disabled={!canEdit}
              value={professionalJourney}
              maxLength={6000}
              onChange={(e) => setProfessionalJourney(e.target.value)}
              placeholder="Career milestones, creative breakthroughs, and artistic evolution..."
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 3 – Featured Work (Repeatable) */}
      <Card id="iac-sec-3" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Briefcase className="h-4 w-4 text-royal-600" />
              Section 3 – Featured Work (Repeatable)
            </CardTitle>
            <CardDescription>
              Portfolios, hairstyles, artwork, music projects, books, films, or signature work.
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setFeaturedWork((prev) => [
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
          {featuredWork.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No featured works added yet.
            </p>
          ) : (
            featuredWork.map((item, idx) => (
              <div
                key={`fw-${idx}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-800">
                    Featured Work #{idx + 1}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setFeaturedWork((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" /> Delete
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Work / Project Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    disabled={!canEdit}
                    value={item.title}
                    onChange={(e) =>
                      setFeaturedWork((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                      )
                    }
                    placeholder="e.g., Monsoon Symphony Album / Lakme Fashion Show"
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
                      setFeaturedWork((prev) =>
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
                    label="Work Image"
                    value={item.imageUrl}
                    disabled={!canEdit}
                    onChange={(nextUrl) =>
                      setFeaturedWork((prev) =>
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
                        setFeaturedWork((prev) =>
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

      {/* Section 4 – Achievements & Recognition (Repeatable) */}
      <Card id="iac-sec-4" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Award className="h-4 w-4 text-royal-600" />
              Section 4 – Achievements &amp; Recognition (Repeatable)
            </CardTitle>
            <CardDescription>
              Awards, honors, Guinness / national titles, and recognition certificates.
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
                    organization: "",
                    year: "",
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
                key={`iac-ach-${idx}`}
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
                      Achievement / Award Title <span className="text-red-500">*</span>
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
                    <Label className="text-xs">Year (Optional)</Label>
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
                      {yearOptions.map((y) => (
                        <option key={y} value={String(y)}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Recognizing Organization (Optional)</Label>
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
                    label="Certificate / Recognition Image"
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

      {/* Section 5 – Media & Publications (Repeatable) */}
      <Card id="iac-sec-5" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
              <Newspaper className="h-4 w-4 text-royal-600" />
              Section 5 – Media &amp; Publications (Repeatable)
            </CardTitle>
            <CardDescription>
              Press features, editorial interviews, books, or magazine coverage (articles &amp; images only).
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
                key={`iac-med-${idx}`}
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
                      {yearOptions.map((y) => (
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

      {/* Section 6 – Professional Links */}
      <Card id="iac-sec-6" className="scroll-mt-24 border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <Globe className="h-4 w-4 text-royal-600" />
            Section 6 – Professional Links
          </CardTitle>
          <CardDescription>
            Profile and channel links only (individual video or reel links are not permitted).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="iacWebsite">Official Website</Label>
            <Input
              id="iacWebsite"
              disabled={!canEdit}
              value={links.website ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, website: e.target.value }))}
              placeholder="https://example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iacInstagram">Instagram</Label>
            <Input
              id="iacInstagram"
              disabled={!canEdit}
              value={links.instagram ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, instagram: e.target.value }))}
              placeholder="https://instagram.com/username"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iacFacebook">Facebook</Label>
            <Input
              id="iacFacebook"
              disabled={!canEdit}
              value={links.facebook ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, facebook: e.target.value }))}
              placeholder="https://facebook.com/page"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iacLinkedin">LinkedIn</Label>
            <Input
              id="iacLinkedin"
              disabled={!canEdit}
              value={links.linkedin ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, linkedin: e.target.value }))}
              placeholder="https://linkedin.com/in/username"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iacYoutubeChannel">YouTube Channel</Label>
            <Input
              id="iacYoutubeChannel"
              disabled={!canEdit}
              value={links.youtubeChannel ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, youtubeChannel: e.target.value }))}
              placeholder="https://youtube.com/@channelhandle"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iacOtherLink">Other Professional Link</Label>
            <Input
              id="iacOtherLink"
              disabled={!canEdit}
              value={links.otherLink ?? ""}
              onChange={(e) => setLinks((p) => ({ ...p, otherLink: e.target.value }))}
              placeholder="https://..."
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 7 – Additional Information */}
      <AdditionalInfoSectionsCard
        id="iac-sec-7"
        sectionNumber={7}
        sections={additionalSections}
        canEdit={canEdit}
        onChange={setAdditionalSections}
        onEnsureProfileId={ensureProfileId}
      />

      {/* Section 8 – SEO & Submission */}
      <CreatorSeoSubmissionCard
        id="iac-sec-8"
        sectionNumber={8}
        seoTitle={seoTitle}
        seoDescription={seoDescription}
        keywordsText={keywordsText}
        slug={slug}
        slugEdited={slugEdited}
        displayName={displayName}
        declarationAccepted={declarationAccepted}
        declarationText={IAC_DECLARATION_TEXT}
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
        description="Reposition and zoom your photo to fit your IAC profile frame."
        onCancel={() => setLogoCropFile(null)}
        onApply={(croppedFile) => {
          setLogoCropFile(null);
          void processPrimaryMediaUpload(croppedFile, "logo");
        }}
      />
    </div>
  );
}
