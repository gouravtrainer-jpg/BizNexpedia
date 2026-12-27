"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Eye,
  FolderGit2,
  Globe,
  GraduationCap,
  Handshake,
  ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { PHONE_COUNTRY_CODES, formatInrFromPaise } from "@/lib/india/constants";
import {
  SUPPORTED_COUNTRIES,
  getIndiaCitySeedOptions,
  getIndiaDistrictsForState,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import {
  INDIVIDUAL_COLLABORATION_OPTIONS,
  INDIVIDUAL_EMPLOYMENT_TYPES,
  INDIVIDUAL_PROFESSIONAL_CATEGORIES,
  INDIVIDUAL_SERVICE_OPTIONS,
  INDIVIDUAL_SPECIALIZATION_SUGGESTIONS,
  INDIVIDUAL_WORKING_MODES,
  normalizeIndividualFieldValues,
  validateIndividualSubmission,
} from "@/lib/profiles/individual";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { CoverBannerInstructions } from "@/components/forms/cover-banner-hint";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EditorialStatusBadge } from "@/components/shared/status-badges";
import type {
  Category,
  CorrectionNote,
  IndividualBookEntry,
  IndividualEmploymentType,
  IndividualExperienceEntry,
  IndividualProfessionalCategory,
  IndividualProjectEntry,
  IndividualQualificationEntry,
  IndividualWorkingMode,
  Profile,
  ProfileEditRequestRecord,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

interface IndividualProfileFormProps {
  categories: Category[];
  individualCategoryId: string;
  enhancementFieldsInDb: boolean;
  onSelectCategoryId: (categoryId: string) => void;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  initialSections?: ProfileSection[];
  initialMedia?: ProfileMedia[];
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
}

const SECTION_LINKS = [
  { id: "ind-sec-1", label: "1. Basic & Category" },
  { id: "ind-sec-2", label: "2. Details & Skills" },
  { id: "ind-sec-3", label: "3. Experience & Stats" },
  { id: "ind-sec-4", label: "4. Achievements & Books" },
  { id: "ind-sec-5", label: "5. Services Offered" },
  { id: "ind-sec-6", label: "6. Social & Contact" },
  { id: "ind-sec-7", label: "7. Collaboration" },
  { id: "ind-sec-8", label: "8. Highlights & Projects" },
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
      parsed = {
        error: `Server returned non-JSON response (HTTP ${res.status}).`,
      };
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
  const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!allowedMimes.has(file.type)) {
    return `Unsupported file type (${file.type || "unknown"}). Use PNG, JPEG, or WebP.`;
  }
  if (file.size <= 0) return "Selected image file is empty.";
  if (file.size > 5 * 1024 * 1024) {
    return `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit.`;
  }
  return null;
}

/**
 * Reusable interactive tag list editor supporting add, inline edit, remove,
 * duplicate prevention, and optional predefined suggestion chips.
 */
function TagListEditor({
  id,
  label,
  tags,
  onChange,
  disabled,
  placeholder,
  suggestions,
  maxItems = 40,
}: {
  id: string;
  label: string;
  tags: string[];
  onChange: (nextTags: string[]) => void;
  disabled: boolean;
  placeholder: string;
  suggestions?: readonly string[];
  maxItems?: number;
}) {
  const [draftTag, setDraftTag] = useState("");
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [dupHint, setDupHint] = useState<string | null>(null);

  function addTag(raw: string) {
    const clean = raw.trim();
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setDupHint(`"${clean}" is already added.`);
      return;
    }
    if (tags.length >= maxItems) {
      setDupHint(`Maximum ${maxItems} entries allowed.`);
      return;
    }
    setDupHint(null);
    onChange([...tags, clean]);
    setDraftTag("");
  }

  function saveEdit(idx: number) {
    const clean = editValue.trim();
    if (!clean) {
      onChange(tags.filter((_, i) => i !== idx));
      setEditingIdx(null);
      setDupHint(null);
      return;
    }
    if (tags.some((t, i) => i !== idx && t.toLowerCase() === clean.toLowerCase())) {
      setDupHint(`"${clean}" already exists.`);
      return;
    }
    setDupHint(null);
    onChange(tags.map((t, i) => (i === idx ? clean : t)));
    setEditingIdx(null);
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          disabled={disabled}
          value={draftTag}
          onChange={(e) => {
            setDraftTag(e.target.value);
            if (dupHint) setDupHint(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag(draftTag);
            }
          }}
          placeholder={placeholder}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !draftTag.trim()}
          onClick={() => addTag(draftTag)}
          className="shrink-0"
        >
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>

      {dupHint && <p className="text-xs font-medium text-amber-700">{dupHint}</p>}

      {suggestions && suggestions.length > 0 && !disabled && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {suggestions
            .filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()))
            .slice(0, 8)
            .map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => addTag(sug)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-royal-300 hover:bg-royal-50 hover:text-royal-700"
              >
                + {sug}
              </button>
            ))}
        </div>
      )}

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {tags.map((tag, idx) =>
            editingIdx === idx ? (
              <div
                key={`${tag}-${idx}`}
                className="inline-flex items-center gap-1 rounded-md border border-royal-300 bg-white px-2 py-0.5 shadow-sm"
              >
                <input
                  type="text"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveEdit(idx);
                    } else if (e.key === "Escape") {
                      setEditingIdx(null);
                      setDupHint(null);
                    }
                  }}
                  aria-label={`Edit ${label} entry`}
                  className="h-6 w-36 text-xs text-navy-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => saveEdit(idx)}
                  aria-label="Save tag edit"
                  className="text-emerald-600 hover:text-emerald-700"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingIdx(null);
                    setDupHint(null);
                  }}
                  aria-label="Cancel tag edit"
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <span
                key={`${tag}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-navy-900"
              >
                <span>{tag}</span>
                {!disabled && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIdx(idx);
                        setEditValue(tag);
                        setDupHint(null);
                      }}
                      aria-label={`Edit ${tag}`}
                      className="text-slate-400 hover:text-royal-600"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(tags.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${tag}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
}

export function IndividualProfileForm({
  categories,
  individualCategoryId,
  enhancementFieldsInDb,
  onSelectCategoryId,
  initialProfile,
  initialFieldValues = {},
  initialSections = [],
  initialMedia = [],
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory = [],
}: IndividualProfileFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);

  const initialNormalized = useMemo(
    () => normalizeIndividualFieldValues(initialFieldValues).fieldValues,
    [initialFieldValues]
  );

  const [profileId, setProfileId] = useState<string | null>(initialProfile?.id ?? null);

  // Section 1: Profile Category & Basic Details
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [tagline, setTagline] = useState(initialProfile?.tagline ?? "");
  const [currentRoleTitle, setCurrentRoleTitle] = useState(
    String(
      initialNormalized.current_role_title ??
        initialProfile?.primary_industry_or_role ??
        ""
    )
  );
  const [professionalCategory, setProfessionalCategory] = useState<
    IndividualProfessionalCategory | ""
  >(
    (String(initialNormalized.professional_category ?? "") as
      | IndividualProfessionalCategory
      | "") || ""
  );
  const [affiliatedOrganisation, setAffiliatedOrganisation] = useState(
    String(initialNormalized.affiliated_organisation ?? "")
  );
  const [totalExperienceYears, setTotalExperienceYears] = useState(
    String(initialNormalized.total_experience_years ?? "")
  );
  const [employmentType, setEmploymentType] = useState<IndividualEmploymentType | "">(
    (String(initialNormalized.employment_type ?? "") as IndividualEmploymentType | "") || ""
  );
  const [workingMode, setWorkingMode] = useState<IndividualWorkingMode | "">(
    (String(initialNormalized.working_mode ?? "") as IndividualWorkingMode | "") || ""
  );
  const [languages, setLanguages] = useState<string[]>(
    Array.isArray(initialNormalized.languages_known)
      ? (initialNormalized.languages_known as string[])
      : []
  );
  const [overview, setOverview] = useState(initialProfile?.overview ?? "");
  const [description, setDescription] = useState(initialProfile?.description ?? "");
  const [establishedYear, setEstablishedYear] = useState<string>(
    initialProfile?.established_year ? String(initialProfile.established_year) : ""
  );

  // Location (India-first)
  const [country, setCountry] = useState(initialProfile?.country ?? "India");
  const [state, setState] = useState(initialProfile?.state ?? "Maharashtra");
  const [district, setDistrict] = useState(initialProfile?.district ?? "");
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [pinCode, setPinCode] = useState(initialProfile?.pin_code ?? "");
  const [addressLine1, setAddressLine1] = useState(initialProfile?.address_line1 ?? "");
  const [addressLine2, setAddressLine2] = useState(initialProfile?.address_line2 ?? "");

  // Media (Profile Photo, Cover Banner, Gallery)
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
  const [uploadingPurpose, setUploadingPurpose] = useState<string | null>(null);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaSuccess, setMediaSuccess] = useState<string | null>(null);
  const [logoPreviewBroken, setLogoPreviewBroken] = useState(false);

  // Section 2: Professional Details & Specialization
  const [specializations, setSpecializations] = useState<string[]>(
    Array.isArray(initialNormalized.specialization)
      ? (initialNormalized.specialization as string[])
      : []
  );
  const [coreSkills, setCoreSkills] = useState<string[]>(
    Array.isArray(initialNormalized.core_skills)
      ? (initialNormalized.core_skills as string[])
      : Array.isArray(initialNormalized.expertise_areas)
      ? (initialNormalized.expertise_areas as string[])
      : []
  );
  const [subjectsTopics, setSubjectsTopics] = useState<string[]>(
    Array.isArray(initialNormalized.subjects_topics)
      ? (initialNormalized.subjects_topics as string[])
      : []
  );
  const [qualifications, setQualifications] = useState<IndividualQualificationEntry[]>(
    Array.isArray(initialNormalized.qualifications_list)
      ? (initialNormalized.qualifications_list as IndividualQualificationEntry[])
      : []
  );
  const [editingQualIdx, setEditingQualIdx] = useState<number | null>(null);
  const [legacyEducationSummary, setLegacyEducationSummary] = useState(
    String(initialNormalized.education_summary ?? "")
  );
  const [certifications, setCertifications] = useState<string[]>(
    Array.isArray(initialNormalized.certifications_list)
      ? (initialNormalized.certifications_list as string[])
      : []
  );

  // Section 3: Professional Experience & Stats
  const [experiences, setExperiences] = useState<IndividualExperienceEntry[]>(
    Array.isArray(initialNormalized.experience_entries)
      ? (initialNormalized.experience_entries as IndividualExperienceEntry[])
      : []
  );
  const [editingExpIdx, setEditingExpIdx] = useState<number | null>(null);
  const [workshopsConducted, setWorkshopsConducted] = useState(
    String(initialNormalized.total_workshops_conducted ?? "")
  );
  const [participantsTrained, setParticipantsTrained] = useState(
    String(initialNormalized.total_participants_trained ?? "")
  );
  const [organizationsServed, setOrganizationsServed] = useState(
    String(initialNormalized.total_organizations_served ?? "")
  );

  // Section 4: Achievements, Recognition & Books
  const [notableAchievements, setNotableAchievements] = useState(
    String(initialNormalized.notable_achievements ?? "")
  );
  const [speakingEngagements, setSpeakingEngagements] = useState<string[]>(
    Array.isArray(initialNormalized.speaking_engagements)
      ? (initialNormalized.speaking_engagements as string[])
      : []
  );
  const [booksAuthored, setBooksAuthored] = useState<IndividualBookEntry[]>(
    Array.isArray(initialNormalized.books_authored)
      ? (initialNormalized.books_authored as IndividualBookEntry[])
      : []
  );
  const [editingBookIdx, setEditingBookIdx] = useState<number | null>(null);

  // Section 5: Services Offered
  const [servicesOffered, setServicesOffered] = useState<string[]>(
    Array.isArray(initialNormalized.services_offered)
      ? (initialNormalized.services_offered as string[])
      : []
  );
  const [servicesOfferedOther, setServicesOfferedOther] = useState(
    String(initialNormalized.services_offered_other ?? "")
  );

  // Section 6: Social Media & Digital Presence
  const [publicEmail, setPublicEmail] = useState(initialProfile?.public_email ?? "");
  const [publicPhoneCountryCode, setPublicPhoneCountryCode] = useState(
    initialProfile?.public_phone_country_code ?? "+91"
  );
  const [publicPhone, setPublicPhone] = useState(initialProfile?.public_phone ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialProfile?.website_url ?? "");
  const [linkedin, setLinkedin] = useState(initialProfile?.social_links?.linkedin ?? "");
  const [facebook, setFacebook] = useState(initialProfile?.social_links?.facebook ?? "");
  const [instagram, setInstagram] = useState(initialProfile?.social_links?.instagram ?? "");
  const [xHandle, setXHandle] = useState(initialProfile?.social_links?.x ?? "");
  const [youtube, setYoutube] = useState(initialProfile?.social_links?.youtube ?? "");
  const [whatsapp, setWhatsapp] = useState(initialProfile?.social_links?.whatsapp ?? "");
  const [googleMaps, setGoogleMaps] = useState(initialProfile?.social_links?.google_maps ?? "");

  // Section 7: Available for Collaboration
  const [availableForCollaboration, setAvailableForCollaboration] = useState<boolean>(
    Boolean(initialNormalized.available_for_collaboration)
  );
  const [collaborationTypes, setCollaborationTypes] = useState<string[]>(
    Array.isArray(initialNormalized.collaboration_types)
      ? (initialNormalized.collaboration_types as string[])
      : []
  );

  // Section 8: Additional Encyclopedia Sections, Projects & SEO
  const [careerHighlights, setCareerHighlights] = useState(
    String(initialNormalized.career_highlights ?? "")
  );
  const [projectsList, setProjectsList] = useState<IndividualProjectEntry[]>(
    Array.isArray(initialNormalized.projects_list)
      ? (initialNormalized.projects_list as IndividualProjectEntry[])
      : []
  );
  const [editingProjIdx, setEditingProjIdx] = useState<number | null>(null);
  const [sections, setSections] = useState<
    Array<{ section_type: string; title: string; content: string; sort_order: number; is_visible: boolean }>
  >(
    initialSections.length > 0
      ? initialSections.map((s) => ({
          section_type: s.section_type,
          title: s.title,
          content: s.content,
          sort_order: s.sort_order,
          is_visible: s.is_visible,
        }))
      : []
  );
  const [seoTitle, setSeoTitle] = useState(initialProfile?.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(initialProfile?.seo_description ?? "");

  // Location lookup & UI status state
  const [fetchedCityOptions, setFetchedCityOptions] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const isIndiaLocation = isIndiaCountry(country);
  const indiaStateOptions = useMemo(() => getIndiaStatesAndUts().map((s) => s.name), []);
  const indiaDistrictOptions = useMemo(
    () => (isIndiaLocation ? getIndiaDistrictsForState(state).map((d) => d.name) : []),
    [isIndiaLocation, state]
  );

  useEffect(() => {
    if (!isIndiaLocation || !state.trim()) {
      setFetchedCityOptions([]);
      return;
    }
    let cancelled = false;
    setCitiesLoading(true);
    const params = new URLSearchParams({
      type: "cities",
      country: country || "India",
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

  const selectedCategory = categories.find((c) => c.id === individualCategoryId);
  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const isStagedEdit = Boolean(editStatus?.isStagedEdit);
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);

  function buildFieldValues() {
    return {
      current_role_title: currentRoleTitle.trim(),
      affiliated_organisation: affiliatedOrganisation.trim(),
      expertise_areas: coreSkills,
      education_summary: legacyEducationSummary.trim(),
      notable_achievements: notableAchievements.trim(),
      languages_known: languages,

      professional_category: professionalCategory,
      total_experience_years: totalExperienceYears.trim(),
      employment_type: employmentType,
      working_mode: workingMode,
      specialization: specializations,
      core_skills: coreSkills,
      subjects_topics: subjectsTopics,
      qualifications_list: qualifications.filter(
        (q) => q.qualificationName.trim() || q.universityOrInstitute.trim() || q.completionYear.trim()
      ),
      certifications_list: certifications,
      experience_entries: experiences.filter(
        (ex) =>
          ex.organizationName.trim() ||
          ex.designation.trim() ||
          ex.startYear.trim() ||
          ex.endYear.trim() ||
          ex.rolesAndResponsibilities.trim() ||
          ex.currentlyWorking
      ),
      total_workshops_conducted: workshopsConducted.trim(),
      total_participants_trained: participantsTrained.trim(),
      total_organizations_served: organizationsServed.trim(),
      speaking_engagements: speakingEngagements,
      books_authored: booksAuthored.filter((b) => b.name.trim() || b.link.trim()),
      services_offered: servicesOffered,
      services_offered_other: servicesOffered.includes("Other") ? servicesOfferedOther.trim() : "",
      available_for_collaboration: availableForCollaboration,
      collaboration_types: availableForCollaboration ? collaborationTypes : [],
      career_highlights: careerHighlights.trim(),
      projects_list: projectsList.filter(
        (p) => p.name.trim() || p.description.trim() || p.url.trim()
      ),
    };
  }

  function buildPayload(overrideMedia?: { logoUrl?: string; coverUrl?: string; gallery?: ProfileMedia[] }) {
    const parsedYear = Number(establishedYear);
    return {
      categoryId: individualCategoryId,
      displayName: displayName.trim(),
      tagline: tagline.trim(),
      overview: overview.trim(),
      description: description.trim(),
      primaryIndustryOrRole: currentRoleTitle.trim() || professionalCategory || "",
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

  async function handleMediaSelected(file: File | undefined, purpose: "logo" | "cover" | "gallery") {
    if (!file) return;
    setMediaError(null);
    setMediaSuccess(null);

    const err = validateImageFile(file);
    if (err) {
      setMediaError(err);
      return;
    }

    let targetId = profileId;
    if (!targetId && displayName.trim().length >= 2) {
      targetId = await saveDraft({ skipRedirect: true });
    }

    if (!targetId) {
      const previewUrl = URL.createObjectURL(file);
      if (purpose === "logo") {
        if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
        setPendingLogo({ file, previewUrl });
        setLogoPreviewBroken(false);
        setMediaSuccess("Profile photo staged. It will upload automatically when you save the draft.");
      } else if (purpose === "cover") {
        if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
        setPendingCover({ file, previewUrl });
        setMediaSuccess("Cover banner staged. It will upload automatically when you save the draft.");
      } else {
        setPendingGallery((prev) => [
          ...prev,
          { localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, file, previewUrl },
        ]);
        setMediaSuccess("Gallery photo staged. It will upload automatically when you save the draft.");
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
        setMediaSuccess("Profile photo uploaded.");
      } else if (purpose === "cover") {
        if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
        setPendingCover(null);
        setCoverUrl(String(data.publicUrl ?? ""));
        setMediaSuccess("Cover banner uploaded.");
      } else if (purpose === "gallery" && data.media) {
        setGalleryMedia((prev) => [...prev, data.media as ProfileMedia]);
        setMediaSuccess("Gallery photo uploaded.");
      }
    } catch (uploadErr) {
      setMediaError(uploadErr instanceof Error ? uploadErr.message : "Upload failed.");
    } finally {
      setUploadingPurpose(null);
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
      setMediaSuccess("Gallery photo removed from pending update draft.");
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
        setMediaError(parsed.message || "Failed to delete gallery photo.");
        return;
      }
      setGalleryMedia((prev) => prev.filter((m) => m.id !== mediaId));
      setMediaSuccess("Gallery photo removed.");
    } finally {
      setDeletingMediaId(null);
    }
  }

  async function saveDraft(options?: { skipRedirect?: boolean }): Promise<string | null> {
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors([]);

    if (displayName.trim().length < 2) {
      setErrorMsg("Please enter your Official Name (at least 2 characters) to save a draft.");
      return null;
    }

    const norm = normalizeIndividualFieldValues(buildFieldValues());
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

      setSuccessMsg("Individual profile draft saved.");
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

    const check = validateIndividualSubmission({
      displayName,
      overview,
      city,
      state,
      fieldValues: buildFieldValues(),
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

      setSuccessMsg("Individual profile submitted for editorial review.");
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

  function toggleService(service: string) {
    setServicesOffered((prev) =>
      prev.includes(service) ? prev.filter((item) => item !== service) : [...prev, service]
    );
  }

  function toggleCollaborationType(option: string) {
    setCollaborationTypes((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  }

  const effectivePhotoPreview = pendingLogo?.previewUrl || logoUrl;
  const effectiveCoverPreview = pendingCover?.previewUrl || coverUrl;

  return (
    <div className="space-y-6 pb-16">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {isEditing
                ? `Edit Individual Profile: ${initialProfile?.display_name}`
                : "Create Individual Profile"}
            </h1>
            {initialProfile && (
              <>
                <Badge variant="outline">{initialProfile.biznex_id}</Badge>
                <EditorialStatusBadge status={initialProfile.editorial_status} />
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Save incomplete drafts at any time, preview updates cleanly, and submit for editorial review when ready.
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
                variant="outline"
                size="sm"
                onClick={() => void saveDraft()}
                disabled={saving || submitting || Boolean(uploadingPurpose)}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isStagedEdit ? "Save Changes" : "Save Draft"}
              </Button>
              <Button
                type="button"
                variant="royal"
                size="sm"
                onClick={handleSubmitForReview}
                disabled={saving || submitting || Boolean(uploadingPurpose)}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {isStagedEdit
                  ? "Submit Updated Profile for Review"
                  : initialProfile?.editorial_status === "changes_requested"
                  ? "Resubmit for Review"
                  : "Submit for Review"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Category Switcher (when creating new profile) */}
      {!isEditing && (
        <Card>
          <CardContent className="grid gap-4 p-5 sm:grid-cols-2 sm:items-center">
            <div className="space-y-1.5">
              <Label htmlFor="categoryId">Profile Category</Label>
              <select
                id="categoryId"
                value={individualCategoryId}
                onChange={(e) => onSelectCategoryId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.id_prefix})
                  </option>
                ))}
              </select>
            </div>
            {selectedCategory && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p className="font-semibold text-navy-800">{selectedCategory.singular_name} Plan Policy</p>
                <p className="mt-1">
                  {selectedCategory.is_paid_required
                    ? `Annual listing fee: ${formatInrFromPaise(selectedCategory.default_plan_amount_paise)} / ${selectedCategory.validity_days} days.`
                    : "Exempt / Free base profile listing — Trainer, Teacher, Educator, Coach & Speaker workflows preserved separately from DOC."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {!enhancementFieldsInDb && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Database migration pending:</strong> Apply{" "}
          <code>202612270001_individual_profile_enhancement.sql</code> in Supabase so new enhanced Individual attributes persist alongside existing fields.
        </div>
      )}

      {/* Editorial Correction Notes */}
      {correctionNotes.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-amber-900">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Editorial Correction Notes
            </CardTitle>
            <CardDescription className="text-amber-800">
              Address reviewer notes below, save draft, and resubmit for editorial review.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {correctionNotes.map((note) => (
              <div key={note.id} className="rounded-md border border-amber-200 bg-white p-3 text-sm text-navy-900">
                {note.field_key && (
                  <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                    {note.field_key}
                  </span>
                )}
                <span>{note.note}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Post-Approval Edit Authorization Controls */}
      {initialProfile?.editorial_status === "approved" && (
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-3 p-5">
            {editStatus?.isStagedEdit ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                <p className="font-semibold">
                  Your profile edit request has been approved. Update your details cleanly — the live public profile remains unchanged until Administrator reapproval.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-900">
                {editStatus?.message ||
                  "This profile is currently approved. Use Request Profile Edit for Administrator authorization."}
              </div>
            )}

            <ProfileEditRequestControls
              profileId={initialProfile.id}
              displayName={initialProfile.display_name}
              biznexId={initialProfile.biznex_id}
              editorialStatus={initialProfile.editorial_status}
              latestRequest={latestEditRequest}
              requestHistory={editRequestHistory}
            />
          </CardContent>
        </Card>
      )}

      {!canEdit && initialProfile?.editorial_status !== "approved" && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          This profile is currently <strong>{initialProfile?.editorial_status.replace("_", " ")}</strong>. Editing is locked while editorial review is active.
        </div>
      )}

      {/* Section Navigation */}
      <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-3">
        {SECTION_LINKS.map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-800 transition hover:border-royal-300 hover:bg-royal-50 hover:text-royal-700"
          >
            {sec.label}
          </a>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          <p className="font-semibold">{errorMsg}</p>
          {validationErrors.length > 1 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
              {validationErrors.slice(1).map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Section 1: Profile Category & Basic Details */}
      <Card id="ind-sec-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-royal-600" />
            Section 1: Profile Category &amp; Basic Details
          </CardTitle>
          <CardDescription>
            Core personal identity, role classification, working mode, location, and profile media.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="indDisplayName">Official Full Name *</Label>
              <Input
                id="indDisplayName"
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Dr. Vikram Patel or Aarav Mehta"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indCurrentRole">Current Role / Designation *</Label>
              <Input
                id="indCurrentRole"
                disabled={!canEdit}
                value={currentRoleTitle}
                onChange={(e) => setCurrentRoleTitle(e.target.value)}
                placeholder="e.g., Corporate Leadership Trainer / Senior Educator"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="indProfessionalCategory">Professional Category</Label>
              <select
                id="indProfessionalCategory"
                disabled={!canEdit}
                value={professionalCategory}
                onChange={(e) =>
                  setProfessionalCategory(e.target.value as IndividualProfessionalCategory | "")
                }
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="">Select category (optional)</option>
                {INDIVIDUAL_PROFESSIONAL_CATEGORIES.map((catOpt) => (
                  <option key={catOpt} value={catOpt}>
                    {catOpt}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indTotalExp">Total Years of Experience</Label>
              <Input
                id="indTotalExp"
                type="number"
                min={0}
                max={80}
                disabled={!canEdit}
                value={totalExperienceYears}
                onChange={(e) => setTotalExperienceYears(e.target.value)}
                placeholder="e.g., 10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indEmploymentType">Employment Type</Label>
              <select
                id="indEmploymentType"
                disabled={!canEdit}
                value={employmentType}
                onChange={(e) =>
                  setEmploymentType(e.target.value as IndividualEmploymentType | "")
                }
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="">Select employment type</option>
                {INDIVIDUAL_EMPLOYMENT_TYPES.map((empOpt) => (
                  <option key={empOpt} value={empOpt}>
                    {empOpt}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indWorkingMode">Working Mode</Label>
              <select
                id="indWorkingMode"
                disabled={!canEdit}
                value={workingMode}
                onChange={(e) =>
                  setWorkingMode(e.target.value as IndividualWorkingMode | "")
                }
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="">Select working mode</option>
                {INDIVIDUAL_WORKING_MODES.map((modeOpt) => (
                  <option key={modeOpt} value={modeOpt}>
                    {modeOpt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="indAffiliatedOrg">Affiliated Organisation / Company</Label>
              <Input
                id="indAffiliatedOrg"
                disabled={!canEdit}
                value={affiliatedOrganisation}
                onChange={(e) => setAffiliatedOrganisation(e.target.value)}
                placeholder="e.g., Indian Institute of Science"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indTagline">Tagline / Subtitle</Label>
              <Input
                id="indTagline"
                disabled={!canEdit}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Concise one-line identity statement"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indEstablishedYear">Active Since (Year)</Label>
              <Input
                id="indEstablishedYear"
                type="number"
                disabled={!canEdit}
                value={establishedYear}
                onChange={(e) => setEstablishedYear(e.target.value)}
                placeholder="e.g., 2016"
              />
            </div>
          </div>

          <TagListEditor
            id="indLanguages"
            label="Languages Spoken (Optional)"
            tags={languages}
            onChange={setLanguages}
            disabled={!canEdit}
            placeholder="Type a language (e.g., English, Hindi) and press Enter"
            suggestions={["English", "Hindi", "Marathi", "Gujarati", "Tamil", "Telugu", "Kannada", "Bengali"]}
          />

          <div className="space-y-1.5">
            <Label htmlFor="indOverview">Encyclopedia Overview *</Label>
            <Textarea
              id="indOverview"
              rows={3}
              disabled={!canEdit}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              placeholder="Neutral, factual summary displayed at the top of your public profile."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="indDescription">Detailed Biography / Background (Optional)</Label>
            <Textarea
              id="indDescription"
              rows={4}
              disabled={!canEdit}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed career narrative, research focus, or pedagogy philosophy."
            />
          </div>

          {/* Location (India-first) */}
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Location Details
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="indCountry">Country *</Label>
                <SearchableCombobox
                  id="indCountry"
                  disabled={!canEdit}
                  value={country}
                  onChange={(val) => {
                    setCountry(val);
                    if (!isIndiaCountry(val)) {
                      setState("");
                      setDistrict("");
                      setCity("");
                    }
                  }}
                  options={[...SUPPORTED_COUNTRIES]}
                  placeholder="Select or enter country"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="indState">State / UT *</Label>
                <SearchableCombobox
                  id="indState"
                  disabled={!canEdit}
                  value={state}
                  onChange={(val) => {
                    if (val.trim().toLowerCase() !== state.trim().toLowerCase()) {
                      setDistrict("");
                      setCity("");
                    }
                    setState(val);
                  }}
                  options={isIndiaLocation ? indiaStateOptions : []}
                  placeholder="Select State / UT"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="indDistrict">District</Label>
                <SearchableCombobox
                  id="indDistrict"
                  disabled={!canEdit}
                  value={district}
                  onChange={(val) => {
                    if (val.trim().toLowerCase() !== district.trim().toLowerCase()) {
                      setCity("");
                    }
                    setDistrict(val);
                  }}
                  options={indiaDistrictOptions}
                  placeholder="Optional district"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="indCity">City *</Label>
                <SearchableCombobox
                  id="indCity"
                  disabled={!canEdit}
                  value={city}
                  onChange={setCity}
                  options={citySuggestions}
                  loading={citiesLoading}
                  placeholder="Select or enter city"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="indAddr1">Address Line 1 (Premium Display)</Label>
                <Input
                  id="indAddr1"
                  disabled={!canEdit}
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  placeholder="Office / studio / campus"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="indAddr2">Address Line 2</Label>
                <Input
                  id="indAddr2"
                  disabled={!canEdit}
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                  placeholder="Locality or landmark"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="indPin">PIN / Postal Code</Label>
                <Input
                  id="indPin"
                  disabled={!canEdit}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="e.g., 440001"
                />
              </div>
            </div>
          </div>

          {/* Profile Photo, Cover & Gallery */}
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Profile Photo &amp; Media
            </p>
            {mediaError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {mediaError}
              </div>
            )}
            {mediaSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{mediaSuccess}</span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <Label htmlFor="indPhotoUrl">Profile Photo</Label>
                <div className="flex items-center gap-3">
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white">
                    {effectivePhotoPreview && !logoPreviewBroken ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={effectivePhotoPreview}
                        alt="Profile photo preview"
                        onError={() => setLogoPreviewBroken(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-wrap gap-2">
                    <Input
                      id="indPhotoUrl"
                      disabled={!canEdit}
                      value={logoUrl}
                      onChange={(e) => {
                        setLogoUrl(e.target.value);
                        setLogoPreviewBroken(false);
                      }}
                      placeholder="https://... or upload"
                      className="min-w-[140px] flex-1 bg-white"
                    />
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleMediaSelected(e.target.files?.[0], "logo");
                        e.target.value = "";
                      }}
                    />
                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(uploadingPurpose)}
                        onClick={() => photoInputRef.current?.click()}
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
                <Label htmlFor="indCoverUrl">Cover Banner (Premium Account)</Label>
                <CoverBannerInstructions compact />
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="indCoverUrl"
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
                      void handleMediaSelected(e.target.files?.[0], "cover");
                      e.target.value = "";
                    }}
                  />
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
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
                {effectiveCoverPreview && (
                  <p className="truncate text-[11px] text-slate-500">
                    {pendingCover ? `Staged: ${pendingCover.file.name}` : "Cover image configured"}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Gallery Photos ({galleryMedia.length + pendingGallery.length})</Label>
                {canEdit && (
                  <>
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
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
                      disabled={Boolean(uploadingPurpose)}
                      onClick={() => galleryInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" /> Add Gallery Photo
                    </Button>
                  </>
                )}
              </div>
              {(galleryMedia.length > 0 || pendingGallery.length > 0) && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {galleryMedia.map((m) => (
                    <div key={m.id} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.public_url} alt={m.alt_text || "Gallery"} className="h-24 w-full object-cover" />
                      {canEdit && (
                        <button
                          type="button"
                          disabled={deletingMediaId === m.id}
                          onClick={() => void handleDeleteGalleryItem(m.id)}
                          className="absolute right-1.5 top-1.5 rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-medium text-red-600 shadow"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                  {pendingGallery.map((g) => (
                    <div key={g.localId} className="relative overflow-hidden rounded-lg border border-dashed border-royal-300 bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={g.previewUrl} alt={g.file.name} className="h-24 w-full object-cover" />
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(g.previewUrl);
                            setPendingGallery((prev) => prev.filter((item) => item.localId !== g.localId));
                          }}
                          className="absolute right-1.5 top-1.5 rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-medium text-red-600 shadow"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Professional Details & Specialization */}
      <Card id="ind-sec-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-royal-600" />
            Section 2: Professional Details &amp; Specialization
          </CardTitle>
          <CardDescription>
            Specializations, core skill tags, teaching/training subjects, repeatable qualifications, and certifications.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <TagListEditor
            id="indSpecialization"
            label="Specialization (Select suggestions or add custom specialization)"
            tags={specializations}
            onChange={setSpecializations}
            disabled={!canEdit}
            placeholder="e.g., Corporate Training & L&D, AI Systems"
            suggestions={INDIVIDUAL_SPECIALIZATION_SUGGESTIONS}
            maxItems={20}
          />

          <TagListEditor
            id="indCoreSkills"
            label="Core Skills * (Editable tag list, duplicates prevented)"
            tags={coreSkills}
            onChange={setCoreSkills}
            disabled={!canEdit}
            placeholder="Type a core skill (e.g., Public Speaking, Python) and press Enter"
            maxItems={40}
          />

          <TagListEditor
            id="indSubjectsTopics"
            label="Subjects / Topics (Teaching, training & speaking topics)"
            tags={subjectsTopics}
            onChange={setSubjectsTopics}
            disabled={!canEdit}
            placeholder="Type a subject or topic and press Enter"
            maxItems={40}
          />

          {/* Qualifications */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="text-sm font-semibold text-navy-900">Qualifications</Label>
                <p className="text-xs text-slate-500">
                  Add academic degrees or diplomas individually (preserved independently from legacy credentials).
                </p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = qualifications.length;
                    setQualifications((prev) => [
                      ...prev,
                      { qualificationName: "", universityOrInstitute: "", completionYear: "" },
                    ]);
                    setEditingQualIdx(nextIdx);
                  }}
                >
                  <Plus className="h-4 w-4" /> Add More Qualifications
                </Button>
              )}
            </div>

            {qualifications.length === 0 ? (
              <p className="text-xs text-slate-500">No structured qualifications added yet.</p>
            ) : (
              <div className="space-y-3">
                {qualifications.map((qual, idx) => {
                  const isRowEditing = !isEditing || editingQualIdx === idx || !qual.qualificationName.trim();
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      {isRowEditing && canEdit ? (
                        <div className="grid gap-3 sm:grid-cols-[1.2fr_1.2fr_0.7fr_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label htmlFor={`qualName-${idx}`} className="text-xs">
                              Qualification Name *
                            </Label>
                            <Input
                              id={`qualName-${idx}`}
                              value={qual.qualificationName}
                              onChange={(e) =>
                                setQualifications((prev) =>
                                  prev.map((q, i) =>
                                    i === idx ? { ...q, qualificationName: e.target.value } : q
                                  )
                                )
                              }
                              placeholder="e.g., M.Tech Computer Science / MBA"
                              className="bg-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`qualUni-${idx}`} className="text-xs">
                              University / Institute Name
                            </Label>
                            <Input
                              id={`qualUni-${idx}`}
                              value={qual.universityOrInstitute}
                              onChange={(e) =>
                                setQualifications((prev) =>
                                  prev.map((q, i) =>
                                    i === idx ? { ...q, universityOrInstitute: e.target.value } : q
                                  )
                                )
                              }
                              placeholder="e.g., IIT Bombay / RTMNU"
                              className="bg-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`qualYear-${idx}`} className="text-xs">
                              Completion Year
                            </Label>
                            <Input
                              id={`qualYear-${idx}`}
                              type="number"
                              min={1950}
                              max={2040}
                              value={qual.completionYear}
                              onChange={(e) =>
                                setQualifications((prev) =>
                                  prev.map((q, i) =>
                                    i === idx ? { ...q, completionYear: e.target.value } : q
                                  )
                                )
                              }
                              placeholder="e.g., 2021"
                              className="bg-white"
                            />
                          </div>
                          <div className="flex gap-1">
                            {isEditing && qual.qualificationName.trim() && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingQualIdx(null)}
                              >
                                Done
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setQualifications((prev) => prev.filter((_, i) => i !== idx));
                                if (editingQualIdx === idx) setEditingQualIdx(null);
                              }}
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <p className="font-semibold text-navy-900">{qual.qualificationName}</p>
                            <p className="text-xs text-slate-600">
                              {[qual.universityOrInstitute, qual.completionYear].filter(Boolean).join(" · ") ||
                                "Institute / Year not specified"}
                            </p>
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingQualIdx(idx)}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setQualifications((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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

            <div className="space-y-1.5 pt-2">
              <Label htmlFor="indLegacyEducation" className="text-xs text-slate-600">
                Education &amp; Credentials Summary (Optional / Preserved Legacy Field)
              </Label>
              <Textarea
                id="indLegacyEducation"
                rows={2}
                disabled={!canEdit}
                value={legacyEducationSummary}
                onChange={(e) => setLegacyEducationSummary(e.target.value)}
                placeholder="Additional academic background or alma mater summary"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <TagListEditor
              id="indCertifications"
              label="Certifications (Certification Name)"
              tags={certifications}
              onChange={setCertifications}
              disabled={!canEdit}
              placeholder="e.g., Certified Corporate Trainer / PMP — press Enter"
              maxItems={30}
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Professional Experience & Stats */}
      <Card id="ind-sec-3">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-royal-600" />
              Section 3: Professional Experience
            </CardTitle>
            <CardDescription>
              Track organizations, designations, tenure, responsibilities, and training/workshop impact stats.
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const nextIdx = experiences.length;
                setExperiences((prev) => [
                  ...prev,
                  {
                    organizationName: "",
                    designation: "",
                    startYear: "",
                    endYear: "",
                    currentlyWorking: false,
                    rolesAndResponsibilities: "",
                  },
                ]);
                setEditingExpIdx(nextIdx);
              }}
            >
              <Plus className="h-4 w-4" /> Add More Experience
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {experiences.length === 0 ? (
            <p className="text-sm text-slate-500">No professional experience entries added yet.</p>
          ) : (
            <div className="space-y-4">
              {experiences.map((exp, idx) => {
                const isRowEditing = !isEditing || editingExpIdx === idx || !exp.organizationName.trim();
                return (
                  <div
                    key={idx}
                    className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
                  >
                    {isRowEditing && canEdit ? (
                      <>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor={`expOrg-${idx}`} className="text-xs">
                              Organization / Institute Name *
                            </Label>
                            <Input
                              id={`expOrg-${idx}`}
                              value={exp.organizationName}
                              onChange={(e) =>
                                setExperiences((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, organizationName: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="e.g., Infosys / IIT Delhi"
                              className="bg-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`expDesig-${idx}`} className="text-xs">
                              Designation *
                            </Label>
                            <Input
                              id={`expDesig-${idx}`}
                              value={exp.designation}
                              onChange={(e) =>
                                setExperiences((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, designation: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="e.g., Lead Technical Trainer"
                              className="bg-white"
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
                          <div className="space-y-1">
                            <Label htmlFor={`expStart-${idx}`} className="text-xs">
                              Start Year
                            </Label>
                            <Input
                              id={`expStart-${idx}`}
                              type="number"
                              min={1950}
                              max={2035}
                              value={exp.startYear}
                              onChange={(e) =>
                                setExperiences((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, startYear: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="e.g., 2019"
                              className="bg-white"
                            />
                          </div>

                          {!exp.currentlyWorking && (
                            <div className="space-y-1">
                              <Label htmlFor={`expEnd-${idx}`} className="text-xs">
                                End Year
                              </Label>
                              <Input
                                id={`expEnd-${idx}`}
                                type="number"
                                min={1950}
                                max={2035}
                                value={exp.endYear}
                                onChange={(e) =>
                                  setExperiences((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, endYear: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="e.g., 2024"
                                className="bg-white"
                              />
                            </div>
                          )}

                          <label className="flex h-10 cursor-pointer items-center gap-2 text-xs font-medium text-navy-900">
                            <input
                              type="checkbox"
                              checked={exp.currentlyWorking}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setExperiences((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, currentlyWorking: checked, endYear: checked ? "" : row.endYear }
                                      : row
                                  )
                                );
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-royal-600"
                            />
                            Currently Working Here
                          </label>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`expRole-${idx}`} className="text-xs">
                            Roles &amp; Responsibilities
                          </Label>
                          <Textarea
                            id={`expRole-${idx}`}
                            rows={2}
                            value={exp.rolesAndResponsibilities}
                            onChange={(e) =>
                              setExperiences((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, rolesAndResponsibilities: e.target.value }
                                    : row
                                )
                              )
                            }
                            placeholder="Key responsibilities, programs delivered, or leadership scope"
                            className="bg-white"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          {isEditing && exp.organizationName.trim() && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingExpIdx(null)}
                            >
                              Done Editing
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setExperiences((prev) => prev.filter((_, i) => i !== idx));
                              if (editingExpIdx === idx) setEditingExpIdx(null);
                            }}
                            className="text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" /> Remove Experience
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                        <div className="space-y-1">
                          <p className="font-semibold text-navy-900">
                            {exp.designation} — {exp.organizationName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {exp.startYear || "—"} –{" "}
                            {exp.currentlyWorking ? "Present" : exp.endYear || "—"}
                          </p>
                          {exp.rolesAndResponsibilities && (
                            <p className="text-xs text-slate-700">{exp.rolesAndResponsibilities}</p>
                          )}
                        </div>
                        {canEdit && (
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingExpIdx(idx)}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit Experience
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setExperiences((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Remove Experience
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

          {/* Optional Impact Statistics */}
          <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="indWorkshops">Total Workshops Conducted (Optional)</Label>
              <Input
                id="indWorkshops"
                type="number"
                min={0}
                disabled={!canEdit}
                value={workshopsConducted}
                onChange={(e) => setWorkshopsConducted(e.target.value)}
                placeholder="e.g., 120"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indParticipants">Total Participants Trained (Optional)</Label>
              <Input
                id="indParticipants"
                type="number"
                min={0}
                disabled={!canEdit}
                value={participantsTrained}
                onChange={(e) => setParticipantsTrained(e.target.value)}
                placeholder="e.g., 5000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indOrgsServed">Total Organizations Served (Optional)</Label>
              <Input
                id="indOrgsServed"
                type="number"
                min={0}
                disabled={!canEdit}
                value={organizationsServed}
                onChange={(e) => setOrganizationsServed(e.target.value)}
                placeholder="e.g., 45"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 4: Achievements, Recognition & Books */}
      <Card id="ind-sec-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-5 w-5 text-gold-600" />
            Section 4: Achievements, Recognition &amp; Books
          </CardTitle>
          <CardDescription>
            Notable awards, speaking engagements, and books authored (Book Name + Amazon / Website Link only).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="indNotableAchievements">Notable Achievements &amp; Awards (Preserved)</Label>
            <Textarea
              id="indNotableAchievements"
              rows={3}
              disabled={!canEdit}
              value={notableAchievements}
              onChange={(e) => setNotableAchievements(e.target.value)}
              placeholder="Major awards, fellowships, patents, or public recognitions."
            />
          </div>

          <TagListEditor
            id="indSpeakingEngagements"
            label="Speaking Engagements (Multiple entries supported)"
            tags={speakingEngagements}
            onChange={setSpeakingEngagements}
            disabled={!canEdit}
            placeholder="e.g., TEDx Pune 2025 Keynote, NASSCOM Summit — press Enter"
            maxItems={30}
          />

          {/* Books Authored */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <BookOpen className="h-4 w-4 text-royal-600" />
                  Books Authored
                </Label>
                <p className="text-xs text-slate-500">Add authored books with Book Name and Amazon / Website Link.</p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = booksAuthored.length;
                    setBooksAuthored((prev) => [...prev, { name: "", link: "" }]);
                    setEditingBookIdx(nextIdx);
                  }}
                >
                  <Plus className="h-4 w-4" /> Add More Books
                </Button>
              )}
            </div>

            {booksAuthored.length === 0 ? (
              <p className="text-xs text-slate-500">No books added yet.</p>
            ) : (
              <div className="space-y-3">
                {booksAuthored.map((book, idx) => {
                  const isRowEditing = !isEditing || editingBookIdx === idx || !book.name.trim();
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      {isRowEditing && canEdit ? (
                        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label htmlFor={`indBookName-${idx}`} className="text-xs">
                              Book Name *
                            </Label>
                            <Input
                              id={`indBookName-${idx}`}
                              value={book.name}
                              onChange={(e) =>
                                setBooksAuthored((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, name: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="e.g., Designing Modern Learning Systems"
                              className="bg-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`indBookLink-${idx}`} className="text-xs">
                              Amazon / Website Link
                            </Label>
                            <Input
                              id={`indBookLink-${idx}`}
                              type="url"
                              value={book.link}
                              onChange={(e) =>
                                setBooksAuthored((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, link: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="https://www.amazon.in/..."
                              className="bg-white"
                            />
                          </div>
                          <div className="flex gap-1">
                            {isEditing && book.name.trim() && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingBookIdx(null)}
                              >
                                Done
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setBooksAuthored((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" /> Remove Book
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <p className="font-semibold text-navy-900">{book.name}</p>
                            {book.link && (
                              <p className="truncate text-xs text-royal-600">{book.link}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingBookIdx(idx)}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit Book
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setBooksAuthored((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove Book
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

      {/* Section 5: Services Offered */}
      <Card id="ind-sec-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-royal-600" />
            Section 5: Services Offered
          </CardTitle>
          <CardDescription>
            Select all professional services you offer (choose &ldquo;Other&rdquo; to enter a custom service).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {INDIVIDUAL_SERVICE_OPTIONS.map((service) => {
              const checked = servicesOffered.includes(service);
              return (
                <button
                  key={service}
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={checked}
                  onClick={() => toggleService(service)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    checked
                      ? "border-royal-600 bg-royal-600 text-white shadow-sm"
                      : "border-slate-300 bg-white text-slate-700 hover:border-royal-300"
                  }`}
                >
                  {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {service}
                </button>
              );
            })}
          </div>

          {servicesOffered.includes("Other") && (
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <Label htmlFor="indServicesOther">Custom Service Description (Other)</Label>
              <Input
                id="indServicesOther"
                disabled={!canEdit}
                value={servicesOfferedOther}
                onChange={(e) => setServicesOfferedOther(e.target.value)}
                placeholder="Specify your custom service..."
                className="bg-white"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section 6: Social Media & Digital Presence */}
      <Card id="ind-sec-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-royal-600" />
            Section 6: Social Media &amp; Digital Presence
          </CardTitle>
          <CardDescription>
            Contact channels, website/portfolio link, and verified social media profiles (public display respects your account plan).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="indPublicEmail">Public Email</Label>
              <Input
                id="indPublicEmail"
                type="email"
                disabled={!canEdit}
                value={publicEmail}
                onChange={(e) => setPublicEmail(e.target.value)}
                placeholder="name@domain.in"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="indPublicPhone">Public Phone</Label>
              <div className="flex gap-2">
                <select
                  aria-label="Country phone code"
                  disabled={!canEdit}
                  value={publicPhoneCountryCode}
                  onChange={(e) => setPublicPhoneCountryCode(e.target.value)}
                  className="h-10 rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-900"
                >
                  {PHONE_COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <Input
                  id="indPublicPhone"
                  disabled={!canEdit}
                  value={publicPhone}
                  onChange={(e) => setPublicPhone(e.target.value)}
                  placeholder="9876543210"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="indWebsiteUrl">Website / Portfolio URL (PDF or Website Link)</Label>
              <Input
                id="indWebsiteUrl"
                type="url"
                disabled={!canEdit}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://yourportfolio.in or https://.../profile.pdf"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indFacebookUrl">Facebook URL</Label>
              <Input
                id="indFacebookUrl"
                type="url"
                disabled={!canEdit}
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="https://facebook.com/..."
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="indLinkedin">LinkedIn URL</Label>
              <Input
                id="indLinkedin"
                type="url"
                disabled={!canEdit}
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="https://linkedin.com/in/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indInstagram">Instagram URL</Label>
              <Input
                id="indInstagram"
                type="url"
                disabled={!canEdit}
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="https://instagram.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indYoutube">YouTube URL</Label>
              <Input
                id="indYoutube"
                type="url"
                disabled={!canEdit}
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                placeholder="https://youtube.com/@..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indX">X (Twitter) URL</Label>
              <Input
                id="indX"
                type="url"
                disabled={!canEdit}
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="https://x.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indWhatsapp">WhatsApp</Label>
              <Input
                id="indWhatsapp"
                disabled={!canEdit}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+919876543210 or https://wa.me/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indMaps">Google Maps URL</Label>
              <Input
                id="indMaps"
                type="url"
                disabled={!canEdit}
                value={googleMaps}
                onChange={(e) => setGoogleMaps(e.target.value)}
                placeholder="https://maps.google.com/?q=..."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 7: Available for Collaboration */}
      <Card id="ind-sec-7">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-5 w-5 text-royal-600" />
            Section 7: Available for Collaboration
          </CardTitle>
          <CardDescription>
            Indicate whether you welcome guest lectures, workshops, podcasts, or consulting collaborations.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Are you available for collaboration?</Label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setAvailableForCollaboration(true)}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  availableForCollaboration
                    ? "border-royal-600 bg-royal-600 text-white"
                    : "border-slate-300 bg-white text-navy-800 hover:bg-slate-50"
                }`}
              >
                Yes
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setAvailableForCollaboration(false);
                  setCollaborationTypes([]);
                }}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  !availableForCollaboration
                    ? "border-navy-800 bg-navy-800 text-white"
                    : "border-slate-300 bg-white text-navy-800 hover:bg-slate-50"
                }`}
              >
                No
              </button>
            </div>
          </div>

          {availableForCollaboration && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <Label>Collaboration Options (Multi-Select)</Label>
              <div className="flex flex-wrap gap-2">
                {INDIVIDUAL_COLLABORATION_OPTIONS.map((opt) => {
                  const checked = collaborationTypes.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={!canEdit}
                      aria-pressed={checked}
                      onClick={() => toggleCollaborationType(opt)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        checked
                          ? "border-royal-600 bg-royal-600 text-white shadow-sm"
                          : "border-slate-300 bg-white text-slate-700 hover:border-royal-300"
                      }`}
                    >
                      {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section 8: Additional Encyclopedia Sections, Projects & SEO */}
      <Card id="ind-sec-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-royal-600" />
            Section 8: Additional Encyclopedia Sections &amp; Projects
          </CardTitle>
          <CardDescription>
            Optional Career Highlights, featured Projects, custom sections, and SEO metadata.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-1.5">
            <Label htmlFor="indCareerHighlights">Career Highlights (Optional)</Label>
            <Textarea
              id="indCareerHighlights"
              rows={3}
              disabled={!canEdit}
              value={careerHighlights}
              onChange={(e) => setCareerHighlights(e.target.value)}
              placeholder="Summarize notable career milestones, leadership impact, or signature breakthroughs."
            />
          </div>

          {/* Projects */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <FolderGit2 className="h-4 w-4 text-royal-600" />
                  Projects (Optional)
                </Label>
                <p className="text-xs text-slate-500">Showcase key projects with name, short description, and optional URL.</p>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextIdx = projectsList.length;
                    setProjectsList((prev) => [...prev, { name: "", description: "", url: "" }]);
                    setEditingProjIdx(nextIdx);
                  }}
                >
                  <Plus className="h-4 w-4" /> Add More Projects
                </Button>
              )}
            </div>

            {projectsList.length === 0 ? (
              <p className="text-xs text-slate-500">No projects added yet.</p>
            ) : (
              <div className="space-y-3">
                {projectsList.map((proj, idx) => {
                  const isRowEditing = !isEditing || editingProjIdx === idx || !proj.name.trim();
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      {isRowEditing && canEdit ? (
                        <div className="space-y-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label htmlFor={`projName-${idx}`} className="text-xs">
                                Project Name *
                              </Label>
                              <Input
                                id={`projName-${idx}`}
                                value={proj.name}
                                onChange={(e) =>
                                  setProjectsList((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, name: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="e.g., National FinTech Curriculum Initiative"
                                className="bg-white"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor={`projUrl-${idx}`} className="text-xs">
                                Project URL (Optional)
                              </Label>
                              <Input
                                id={`projUrl-${idx}`}
                                type="url"
                                value={proj.url}
                                onChange={(e) =>
                                  setProjectsList((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, url: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="https://..."
                                className="bg-white"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`projDesc-${idx}`} className="text-xs">
                              Short Project Description
                            </Label>
                            <Textarea
                              id={`projDesc-${idx}`}
                              rows={2}
                              value={proj.description}
                              onChange={(e) =>
                                setProjectsList((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, description: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Concise summary of project outcome or impact"
                              className="bg-white"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            {isEditing && proj.name.trim() && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingProjIdx(null)}
                              >
                                Done
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProjectsList((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" /> Remove Project
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                          <div className="space-y-1">
                            <p className="font-semibold text-navy-900">{proj.name}</p>
                            {proj.description && (
                              <p className="text-xs text-slate-600">{proj.description}</p>
                            )}
                            {proj.url && (
                              <p className="truncate text-xs text-royal-600">{proj.url}</p>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingProjIdx(idx)}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setProjectsList((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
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

          {/* Custom Additional Encyclopedia Sections (Preserved) */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold text-navy-900">
                Custom Encyclopedia Sections
              </Label>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSections((prev) => [
                      ...prev,
                      {
                        section_type: "custom",
                        title: "",
                        content: "",
                        sort_order: prev.length,
                        is_visible: true,
                      },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" /> Add Custom Section
                </Button>
              )}
            </div>
            {sections.map((sec, idx) => (
              <div key={idx} className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center gap-2">
                  <Input
                    disabled={!canEdit}
                    value={sec.title}
                    placeholder="Section Heading"
                    onChange={(e) => {
                      const next = [...sections];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setSections(next);
                    }}
                  />
                  {canEdit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove custom section"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  )}
                </div>
                <Textarea
                  disabled={!canEdit}
                  rows={2}
                  value={sec.content}
                  placeholder="Section narrative..."
                  onChange={(e) => {
                    const next = [...sections];
                    next[idx] = { ...next[idx], content: e.target.value };
                    setSections(next);
                  }}
                />
              </div>
            ))}
          </div>

          {/* SEO Metadata */}
          <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="indSeoTitle">SEO Meta Title</Label>
              <Input
                id="indSeoTitle"
                disabled={!canEdit}
                value={seoTitle}
                maxLength={160}
                placeholder={displayName || "Custom search title"}
                onChange={(e) => setSeoTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="indSeoDesc">SEO Meta Description</Label>
              <Textarea
                id="indSeoDesc"
                rows={2}
                disabled={!canEdit}
                value={seoDescription}
                maxLength={320}
                placeholder="Concise search snippet summary"
                onChange={(e) => setSeoDescription(e.target.value)}
              />
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handlePreviewProfile()}
                disabled={saving || submitting || Boolean(uploadingPurpose)}
              >
                <Eye className="h-4 w-4" /> Preview Profile
              </Button>
            ) : (
              profileId && (
                <Button asChild variant="outline">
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
                  variant="outline"
                  onClick={() => void saveDraft()}
                  disabled={saving || submitting || Boolean(uploadingPurpose)}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {isStagedEdit ? "Save Changes" : "Save Draft"}
                </Button>
                <Button
                  type="button"
                  variant="royal"
                  onClick={handleSubmitForReview}
                  disabled={saving || submitting || Boolean(uploadingPurpose)}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {isStagedEdit
                    ? "Submit Updated Profile for Review"
                    : initialProfile?.editorial_status === "changes_requested"
                    ? "Resubmit for Review"
                    : "Submit for Review"}
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
