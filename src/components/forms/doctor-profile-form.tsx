"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  Handshake,
  ImageIcon,
  Loader2,
  Phone,
  Plus,
  Save,
  Send,
  ShieldAlert,
  Stethoscope,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { PHONE_COUNTRY_CODES } from "@/lib/india/constants";
import {
  SUPPORTED_COUNTRIES,
  getIndiaCitySeedOptions,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import {
  DOCTOR_COLLABORATION_TYPES,
  DOCTOR_CONSULTATION_MODES,
  DOCTOR_DECLARATION_TEXT,
  DOCTOR_QUALIFICATION_OPTIONS,
  DOCTOR_SPECIALIZATION_OPTIONS,
  normalizeDoctorFieldValues,
  validateDoctorSubmission,
} from "@/lib/profiles/doctor";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { EditorialStatusBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Textarea } from "@/components/ui/textarea";
import type {
  Category,
  CorrectionNote,
  DoctorConsultationMode,
  DoctorPublicationEntry,
  Profile,
  ProfileEditRequestRecord,
} from "@/types/database";

interface DoctorProfileFormProps {
  categories: Category[];
  doctorCategoryId: string;
  doctorCategoryInDb: boolean;
  onSelectCategoryId: (nextCategoryId: string) => void;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
}

const SECTION_LINKS = [
  { id: "doc-sec-1", label: "1. Basic & Personal" },
  { id: "doc-sec-2", label: "2. Professional" },
  { id: "doc-sec-3", label: "3. Hospital / Clinic" },
  { id: "doc-sec-4", label: "4. Achievements" },
  { id: "doc-sec-5", label: "5. Books / Publications" },
  { id: "doc-sec-6", label: "6. Collaboration" },
  { id: "doc-sec-7", label: "7. Contact & Social" },
  { id: "doc-sec-8", label: "8. Declaration" },
] as const;

function validateImageFile(file: File): string | null {
  const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
  const maxBytes = 5 * 1024 * 1024;
  if (!allowedMimes.has(file.type)) {
    return `Unsupported file type (${file.type || "unknown"}). Please upload PNG, JPEG, or WebP.`;
  }
  if (file.size <= 0) return "Selected file is empty.";
  if (file.size > maxBytes) {
    return "Image size exceeds the 5 MB limit.";
  }
  return null;
}

async function parseApiResponse(res: Response): Promise<{
  ok: boolean;
  message: string;
  data: Record<string, unknown>;
}> {
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (res.ok) return { ok: true, message: "", data };

  const errorText =
    typeof data.error === "string" && data.error.trim().length > 0
      ? data.error.trim()
      : `Request failed (HTTP ${res.status})`;

  const issues = data.issues as
    | { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] }
    | undefined;
  if (issues?.fieldErrors) {
    const firstFieldEntry = Object.entries(issues.fieldErrors).find(
      ([, msgs]) => Array.isArray(msgs) && msgs.length > 0
    );
    if (firstFieldEntry?.[1]?.[0]) {
      return {
        ok: false,
        message: `${errorText}: ${firstFieldEntry[0]} — ${firstFieldEntry[1][0]}`,
        data,
      };
    }
  }
  return { ok: false, message: errorText, data };
}

export function DoctorProfileForm({
  categories,
  doctorCategoryId,
  doctorCategoryInDb,
  onSelectCategoryId,
  initialProfile,
  initialFieldValues = {},
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory = [],
}: DoctorProfileFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);
  const initialNormalized = useMemo(
    () => normalizeDoctorFieldValues(initialFieldValues).fieldValues,
    [initialFieldValues]
  );

  const [profileId, setProfileId] = useState<string | null>(initialProfile?.id ?? null);

  // Section 1: Basic & Personal Details
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [professionalTitle, setProfessionalTitle] = useState(initialProfile?.tagline ?? "");
  const [logoUrl, setLogoUrl] = useState(initialProfile?.logo_url ?? "");
  const [pendingLogo, setPendingLogo] = useState<{ file: File; previewUrl: string } | null>(null);
  const [logoPreviewBroken, setLogoPreviewBroken] = useState(false);
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [state, setState] = useState(initialProfile?.state ?? "Maharashtra");
  const [country, setCountry] = useState(initialProfile?.country ?? "India");
  const [languagesInput, setLanguagesInput] = useState<string>(
    Array.isArray(initialNormalized.languages_known)
      ? (initialNormalized.languages_known as string[]).join(", ")
      : ""
  );

  // Section 2: Professional Details
  const [medicalQualification, setMedicalQualification] = useState(
    String(initialNormalized.medical_qualification ?? "")
  );
  const [specialization, setSpecialization] = useState(
    String(initialNormalized.specialization ?? initialProfile?.primary_industry_or_role ?? "")
  );
  const [experienceYears, setExperienceYears] = useState(
    String(initialNormalized.total_experience_years ?? "")
  );
  const [medicalRegNumber, setMedicalRegNumber] = useState(
    String(initialNormalized.medical_registration_number ?? "")
  );
  const [medicalRegCouncil, setMedicalRegCouncil] = useState(
    String(initialNormalized.medical_registration_council ?? "")
  );
  const [shortBiography, setShortBiography] = useState(initialProfile?.overview ?? "");

  // Section 3: Hospital / Clinic Details
  const [hospitalClinicName, setHospitalClinicName] = useState(
    String(initialNormalized.hospital_clinic_name ?? "")
  );
  const [currentDesignation, setCurrentDesignation] = useState(
    String(initialNormalized.current_designation ?? "")
  );
  const [practiceAddress, setPracticeAddress] = useState(initialProfile?.address_line1 ?? "");
  const [practiceCity, setPracticeCity] = useState(
    String(initialNormalized.practice_city ?? initialProfile?.city ?? "")
  );
  const [consultationMode, setConsultationMode] = useState<DoctorConsultationMode | "">(
    (String(initialNormalized.consultation_mode ?? "") as DoctorConsultationMode | "") || ""
  );

  // Section 4: Achievements (single optional field)
  const [achievementsSummary, setAchievementsSummary] = useState(
    String(initialNormalized.achievements_summary ?? "")
  );

  // Section 5: Books / Publications (optional repeatable list)
  const [publications, setPublications] = useState<DoctorPublicationEntry[]>(
    Array.isArray(initialNormalized.books_publications)
      ? (initialNormalized.books_publications as DoctorPublicationEntry[])
      : []
  );

  // Section 6: Available for Collaboration
  const [availableForCollaboration, setAvailableForCollaboration] = useState<boolean>(
    Boolean(initialNormalized.available_for_collaboration)
  );
  const [collaborationTypes, setCollaborationTypes] = useState<string[]>(
    Array.isArray(initialNormalized.collaboration_types)
      ? (initialNormalized.collaboration_types as string[])
      : []
  );

  // Section 7: Public Contact & Social Links (single contact section)
  const [publicPhoneCountryCode, setPublicPhoneCountryCode] = useState(
    initialProfile?.public_phone_country_code ?? "+91"
  );
  const [publicPhone, setPublicPhone] = useState(initialProfile?.public_phone ?? "");
  const [publicEmail, setPublicEmail] = useState(initialProfile?.public_email ?? "");
  const [whatsapp, setWhatsapp] = useState(initialProfile?.social_links?.whatsapp ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialProfile?.website_url ?? "");
  const [instagram, setInstagram] = useState(initialProfile?.social_links?.instagram ?? "");
  const [linkedin, setLinkedin] = useState(initialProfile?.social_links?.linkedin ?? "");
  const [youtube, setYoutube] = useState(initialProfile?.social_links?.youtube ?? "");

  // Section 8: Declaration & Submission
  const [declarationAccepted, setDeclarationAccepted] = useState<boolean>(
    Boolean(initialNormalized.declaration_accepted)
  );

  // City location options
  const [fetchedCityOptions, setFetchedCityOptions] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaSuccess, setMediaSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const indiaStates = useMemo(
    () => getIndiaStatesAndUts().map((s) => s.name),
    []
  );
  const indiaSelected = isIndiaCountry(country);

  useEffect(() => {
    if (!indiaSelected || !state.trim()) {
      setFetchedCityOptions([]);
      return;
    }
    let cancelled = false;
    setCitiesLoading(true);
    const params = new URLSearchParams({
      type: "cities",
      country: country || "India",
      state: state.trim(),
      limit: "150",
    });
    fetch(`/api/locations?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: string[] }) => {
        if (!cancelled) {
          setFetchedCityOptions(Array.isArray(data.items) ? data.items : []);
        }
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
  }, [country, indiaSelected, state]);

  const citySuggestions = useMemo(() => {
    if (!indiaSelected) return [];
    const seeds = getIndiaCitySeedOptions(state);
    return Array.from(new Set([...fetchedCityOptions, ...seeds]));
  }, [fetchedCityOptions, indiaSelected, state]);

  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);
  const isStagedEdit = Boolean(editStatus?.isStagedEdit);

  function buildDoctorFieldValues() {
    return {
      languages_known: languagesInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      medical_qualification: medicalQualification.trim(),
      specialization: specialization.trim(),
      total_experience_years: experienceYears.trim(),
      medical_registration_number: medicalRegNumber.trim(),
      medical_registration_council: medicalRegCouncil.trim(),
      hospital_clinic_name: hospitalClinicName.trim(),
      current_designation: currentDesignation.trim(),
      practice_city: practiceCity.trim(),
      consultation_mode: consultationMode,
      achievements_summary: achievementsSummary.trim(),
      books_publications: publications
        .filter((p) => p.name.trim() || p.link.trim())
        .map((p) => ({ name: p.name.trim(), link: p.link.trim() })),
      available_for_collaboration: availableForCollaboration,
      collaboration_types: availableForCollaboration ? collaborationTypes : [],
      declaration_accepted: declarationAccepted,
    };
  }

  function buildPayload(overrideLogoUrl?: string) {
    return {
      categoryId: doctorCategoryId,
      displayName: displayName.trim(),
      tagline: professionalTitle.trim(),
      overview: shortBiography.trim(),
      description: "",
      primaryIndustryOrRole: specialization.trim(),
      establishedYear: null,
      addressLine1: practiceAddress.trim(),
      addressLine2: "",
      city: city.trim(),
      district: "",
      state: state.trim(),
      pinCode: "",
      country: country.trim() || "India",
      publicEmail: publicEmail.trim(),
      publicPhoneCountryCode,
      publicPhone: publicPhone.trim(),
      websiteUrl: websiteUrl.trim(),
      socialLinks: {
        linkedin: linkedin.trim(),
        instagram: instagram.trim(),
        youtube: youtube.trim(),
        whatsapp: whatsapp.trim(),
        x: "",
        facebook: "",
        google_maps: "",
      },
      logoUrl: overrideLogoUrl !== undefined ? overrideLogoUrl : logoUrl.trim(),
      coverUrl: "",
      seoTitle: displayName.trim(),
      seoDescription:
        professionalTitle.trim() ||
        shortBiography.trim().slice(0, 155) ||
        `${displayName.trim()} - Doctor / Medical Professional`,
      fieldValues: buildDoctorFieldValues(),
      sections: [],
    };
  }

  async function uploadPhotoToServer(file: File, targetProfileId: string): Promise<string> {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("purpose", "logo");
    fd.append("profileId", targetProfileId);

    const res = await fetch("/api/upload", {
      method: "POST",
      credentials: "same-origin",
      body: fd,
    });
    const parsed = await parseApiResponse(res);
    if (!parsed.ok) {
      throw new Error(parsed.message || "Profile photo upload failed.");
    }
    return String(parsed.data.publicUrl ?? "");
  }

  async function handlePhotoSelected(file: File | undefined) {
    if (!file) return;
    setMediaError(null);
    setMediaSuccess(null);

    const err = validateImageFile(file);
    if (err) {
      setMediaError(err);
      return;
    }

    let targetId = profileId;
    if (!targetId && doctorCategoryInDb && displayName.trim().length >= 2) {
      targetId = await saveDraft({ skipRedirect: true });
    }

    if (!targetId) {
      if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
      setPendingLogo({ file, previewUrl: URL.createObjectURL(file) });
      setLogoPreviewBroken(false);
      setMediaSuccess("Profile photo staged. It will upload automatically when you save the draft.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const publicUrl = await uploadPhotoToServer(file, targetId);
      if (pendingLogo) {
        URL.revokeObjectURL(pendingLogo.previewUrl);
        setPendingLogo(null);
      }
      setLogoUrl(publicUrl);
      setLogoPreviewBroken(false);
      setMediaSuccess("Profile photo uploaded.");
    } catch (uploadErr) {
      setMediaError(
        uploadErr instanceof Error ? uploadErr.message : "Failed to upload photo."
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRemovePhoto() {
    setMediaError(null);
    setMediaSuccess(null);
    if (pendingLogo) {
      URL.revokeObjectURL(pendingLogo.previewUrl);
      setPendingLogo(null);
    }
    setLogoUrl("");
    setLogoPreviewBroken(false);
    if (profileId) {
      await fetch(`/api/profiles/${profileId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload("")),
      }).catch(() => null);
    }
  }

  async function saveDraft(options?: { skipRedirect?: boolean }): Promise<string | null> {
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors([]);

    if (!doctorCategoryInDb) {
      setErrorMsg(
        "The Doctor profile category has not yet been enabled in the database. Please apply migration 202612250001_doctor_profile_category.sql first."
      );
      return null;
    }

    if (displayName.trim().length < 2) {
      setErrorMsg("Please enter your Full Name (at least 2 characters) to save a draft.");
      return null;
    }

    const normalizedCheck = normalizeDoctorFieldValues(buildDoctorFieldValues());
    if (normalizedCheck.error) {
      setErrorMsg(normalizedCheck.error);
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
      if (savedId && pendingLogo) {
        try {
          setUploadingPhoto(true);
          const publicUrl = await uploadPhotoToServer(pendingLogo.file, savedId);
          URL.revokeObjectURL(pendingLogo.previewUrl);
          setPendingLogo(null);
          setLogoUrl(publicUrl);
          await fetch(`/api/profiles/${savedId}`, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildPayload(publicUrl)),
          }).catch(() => null);
        } catch (photoErr) {
          setMediaError(
            photoErr instanceof Error ? photoErr.message : "Photo upload failed after saving draft."
          );
        } finally {
          setUploadingPhoto(false);
        }
      }

      if (!profileId && savedId) {
        setProfileId(savedId);
        if (!options?.skipRedirect && typeof window !== "undefined") {
          window.history.replaceState(null, "", `/dashboard/profiles/${savedId}/edit`);
        }
      }

      setSuccessMsg("Doctor profile draft saved.");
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

  async function handleSubmitForReview() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors([]);

    const check = validateDoctorSubmission({
      displayName,
      overview: shortBiography,
      city,
      state,
      fieldValues: buildDoctorFieldValues(),
    });

    if (!check.ok) {
      setValidationErrors(check.errors);
      setErrorMsg(check.errors[0]);
      return;
    }

    setSubmitting(true);
    try {
      const savedId = await saveDraft({ skipRedirect: true });
      const targetId = savedId ?? profileId;
      if (!targetId) {
        return;
      }

      const res = await fetch(`/api/profiles/${targetId}/submit`, {
        method: "POST",
        credentials: "same-origin",
      });
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        setErrorMsg(parsed.message || "Submission failed.");
        return;
      }

      setSuccessMsg("Doctor profile submitted for editorial review.");
      router.push("/dashboard/profiles");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Failed to submit Doctor profile: ${err.message}`
          : "Failed to submit Doctor profile."
      );
    } finally {
      setSubmitting(false);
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

  function addPublicationRow() {
    setPublications((prev) => [...prev, { name: "", link: "" }]);
  }

  function updatePublicationRow(idx: number, key: "name" | "link", value: string) {
    setPublications((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [key]: value } : row))
    );
  }

  function removePublicationRow(idx: number) {
    setPublications((prev) => prev.filter((_, i) => i !== idx));
  }

  function toggleCollaborationType(option: string) {
    setCollaborationTypes((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  }

  const effectivePhotoPreview = pendingLogo?.previewUrl || logoUrl;

  return (
    <div className="space-y-6 pb-16">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {isEditing ? `Edit Doctor Profile: ${initialProfile?.display_name}` : "Create Doctor Profile"}
            </h1>
            {initialProfile && <EditorialStatusBadge status={initialProfile.editorial_status} />}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dedicated Doctor / Medical Professional submission form (8 sections). Medical registration details are reviewed separately before verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handlePreviewProfile()}
              disabled={saving || submitting || uploadingPhoto}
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
                disabled={saving || submitting || uploadingPhoto}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isStagedEdit ? "Save Changes" : "Save Draft"}
              </Button>
              <Button
                type="button"
                variant="royal"
                size="sm"
                onClick={handleSubmitForReview}
                disabled={saving || submitting || uploadingPhoto}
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
              <Label htmlFor="doctorCategorySelector">Profile Category</Label>
              <select
                id="doctorCategorySelector"
                value={doctorCategoryId}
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
            <div className="rounded-lg border border-royal-100 bg-royal-50/70 p-3 text-xs text-navy-800">
              <p className="flex items-center gap-1.5 font-semibold">
                <Stethoscope className="h-4 w-4 text-royal-600" />
                Doctor / Medical Professional (DOC)
              </p>
              <p className="mt-1 text-slate-600">
                Separate dedicated workflow for licensed medical practitioners. Medical verification badge is granted only after administrator review.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {!doctorCategoryInDb && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Database migration pending:</strong> Apply{" "}
          <code>202612250001_doctor_profile_category.sql</code> in Supabase to activate Doctor profile persistence.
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
              Review each note below, update the relevant section, and resubmit for editorial review.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {correctionNotes.map((note) => (
              <div
                key={note.id}
                className="rounded-md border border-amber-200 bg-white p-3 text-sm text-navy-900"
              >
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

      {/* Post-approval Edit Authorization Controls */}
      {initialProfile?.editorial_status === "approved" && (
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-3 p-5">
            {editStatus?.isStagedEdit ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                <p className="font-semibold">
                  Your profile edit request is approved. Update your details and submit for reapproval.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-900">
                {editStatus?.message ||
                  "This profile is currently approved. Request Profile Edit for Administrator authorization."}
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
          This profile is currently{" "}
          <strong>{initialProfile?.editorial_status.replace("_", " ")}</strong>. Editing is locked while editorial review is active.
        </div>
      )}

      {/* Quick Section Jump Bar */}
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

      {/* Section 1: Basic & Personal Details */}
      <Card id="doc-sec-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-royal-600" />
            Section 1: Basic &amp; Personal Details
          </CardTitle>
          <CardDescription>
            Core personal and geographic identity displayed on your medical profile.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docFullName">Full Name *</Label>
              <Input
                id="docFullName"
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Dr. Ananya Deshmukh"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docTitle">Professional Title</Label>
              <Input
                id="docTitle"
                disabled={!canEdit}
                value={professionalTitle}
                onChange={(e) => setProfessionalTitle(e.target.value)}
                placeholder="e.g., Senior Consultant Cardiologist"
              />
            </div>
          </div>

          {/* Profile Photo */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <Label htmlFor="docPhotoUrl">Profile Photo</Label>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white">
                {effectivePhotoPreview && !logoPreviewBroken ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={effectivePhotoPreview}
                    alt="Doctor profile photo preview"
                    onError={() => setLogoPreviewBroken(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-slate-400" />
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="docPhotoUrl"
                    disabled={!canEdit}
                    value={logoUrl}
                    onChange={(e) => {
                      setLogoUrl(e.target.value);
                      setLogoPreviewBroken(false);
                    }}
                    placeholder="Uploaded URL or paste https://..."
                    className="min-w-[200px] flex-1 bg-white"
                  />
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={!canEdit || uploadingPhoto}
                    className="hidden"
                    onChange={(e) => {
                      void handlePhotoSelected(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {uploadingPhoto ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      Upload Photo
                    </Button>
                  )}
                  {canEdit && effectivePhotoPreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => void handleRemovePhoto()}
                    >
                      <X className="h-4 w-4" /> Remove
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Supports PNG, JPEG, and WebP up to 5 MB. Stored securely in BizNexpedia Storage.
                </p>
              </div>
            </div>
            {mediaError && <p className="text-xs text-red-600">{mediaError}</p>}
            {mediaSuccess && <p className="text-xs text-emerald-700">{mediaSuccess}</p>}
          </div>

          {/* Country, State, City */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="docCountry">Country</Label>
              <select
                id="docCountry"
                disabled={!canEdit}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docState">State *</Label>
              {indiaSelected ? (
                <SearchableCombobox
                  id="docState"
                  disabled={!canEdit}
                  value={state}
                  onChange={(val) => setState(val)}
                  options={indiaStates}
                  placeholder="Select State / UT"
                />
              ) : (
                <Input
                  id="docState"
                  disabled={!canEdit}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="State / Province"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docCity">City *</Label>
              {indiaSelected ? (
                <SearchableCombobox
                  id="docCity"
                  disabled={!canEdit}
                  value={city}
                  onChange={(val) => {
                    setCity(val);
                    if (!practiceCity.trim()) setPracticeCity(val);
                  }}
                  options={citySuggestions}
                  loading={citiesLoading}
                  placeholder="Select or type City"
                />
              ) : (
                <Input
                  id="docCity"
                  disabled={!canEdit}
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (!practiceCity.trim()) setPracticeCity(e.target.value);
                  }}
                  placeholder="City"
                />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="docLanguages">Languages</Label>
            <Input
              id="docLanguages"
              disabled={!canEdit}
              value={languagesInput}
              onChange={(e) => setLanguagesInput(e.target.value)}
              placeholder="e.g., English, Hindi, Marathi (comma-separated)"
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Professional Details */}
      <Card id="doc-sec-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-royal-600" />
            Section 2: Professional Details
          </CardTitle>
          <CardDescription>
            Qualifications, clinical specialty, and statutory medical council registration details.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docQualification">Medical Qualification *</Label>
              <SearchableCombobox
                id="docQualification"
                disabled={!canEdit}
                value={medicalQualification}
                onChange={setMedicalQualification}
                options={[...DOCTOR_QUALIFICATION_OPTIONS]}
                placeholder="Select or type e.g., MBBS, MD"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docSpecialization">Specialization *</Label>
              <SearchableCombobox
                id="docSpecialization"
                disabled={!canEdit}
                value={specialization}
                onChange={setSpecialization}
                options={[...DOCTOR_SPECIALIZATION_OPTIONS]}
                placeholder="Select or type e.g., Cardiology"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="docExperience">Total Experience (years)</Label>
              <Input
                id="docExperience"
                type="number"
                min={0}
                max={80}
                disabled={!canEdit}
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
                placeholder="e.g., 12"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docRegNumber">Medical Registration Number *</Label>
              <Input
                id="docRegNumber"
                disabled={!canEdit}
                value={medicalRegNumber}
                onChange={(e) => setMedicalRegNumber(e.target.value)}
                placeholder="e.g., MMC-2016/04/1234"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docRegCouncil">Medical Registration Council *</Label>
              <Input
                id="docRegCouncil"
                disabled={!canEdit}
                value={medicalRegCouncil}
                onChange={(e) => setMedicalRegCouncil(e.target.value)}
                placeholder="e.g., NMC / State Medical Council"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <ShieldAlert className="mr-1.5 inline h-3.5 w-3.5 text-gold-600" />
            Submitting a Medical Registration Number does not automatically grant a Verified badge. Registration details are independently reviewed by BizNexpedia administrators.
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="docBio">Short Professional Biography *</Label>
            <Textarea
              id="docBio"
              rows={4}
              disabled={!canEdit}
              value={shortBiography}
              onChange={(e) => setShortBiography(e.target.value)}
              placeholder="Concise summary of clinical expertise, training background, and patient focus."
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Hospital / Clinic Details */}
      <Card id="doc-sec-3">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-royal-600" />
            Section 3: Hospital / Clinic Details
          </CardTitle>
          <CardDescription>
            Primary practice hospital or clinic location and consultation availability.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docHospitalName">Hospital or Clinic Name *</Label>
              <Input
                id="docHospitalName"
                disabled={!canEdit}
                value={hospitalClinicName}
                onChange={(e) => setHospitalClinicName(e.target.value)}
                placeholder="e.g., Apollo Hospitals / Heart Care Clinic"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docDesignation">Current Designation</Label>
              <Input
                id="docDesignation"
                disabled={!canEdit}
                value={currentDesignation}
                onChange={(e) => setCurrentDesignation(e.target.value)}
                placeholder="e.g., Head of Department / Consultant"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docPracticeAddress">Practice Address</Label>
              <Input
                id="docPracticeAddress"
                disabled={!canEdit}
                value={practiceAddress}
                onChange={(e) => setPracticeAddress(e.target.value)}
                placeholder="Street, Wing / Building, Locality"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docPracticeCity">City</Label>
              <Input
                id="docPracticeCity"
                disabled={!canEdit}
                value={practiceCity}
                onChange={(e) => setPracticeCity(e.target.value)}
                placeholder="Practice city"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="docConsultationMode">Consultation Mode *</Label>
            <div id="docConsultationMode" className="flex flex-wrap gap-2">
              {DOCTOR_CONSULTATION_MODES.map((mode) => {
                const selected = consultationMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setConsultationMode(mode)}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                      selected
                        ? "border-royal-600 bg-royal-600 text-white shadow-sm"
                        : "border-slate-300 bg-white text-navy-800 hover:bg-slate-50"
                    } disabled:opacity-60`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 4: Achievements */}
      <Card id="doc-sec-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-5 w-5 text-gold-600" />
            Section 4: Achievements
          </CardTitle>
          <CardDescription>
            Optional combined summary of awards, recognitions, research, and notable contributions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <Label htmlFor="docAchievements">
            Awards, Recognitions, Research &amp; Notable Contributions
          </Label>
          <Textarea
            id="docAchievements"
            rows={4}
            disabled={!canEdit}
            value={achievementsSummary}
            onChange={(e) => setAchievementsSummary(e.target.value)}
            placeholder="Share medical awards, peer-reviewed research highlights, fellowships, or community health contributions."
          />
        </CardContent>
      </Card>

      {/* Section 5: Books / Publications */}
      <Card id="doc-sec-5">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-royal-600" />
              Section 5: Books / Publications
            </CardTitle>
            <CardDescription>
              Optional repeatable list of published books or articles with valid Amazon or website links.
            </CardDescription>
          </div>
          {canEdit && (
            <Button type="button" variant="outline" size="sm" onClick={addPublicationRow}>
              <Plus className="h-4 w-4" /> Add Entry
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {publications.length === 0 ? (
            <p className="text-sm text-slate-500">
              No books or publications added yet.
            </p>
          ) : (
            publications.map((pub, idx) => (
              <div
                key={idx}
                className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              >
                <div className="space-y-1">
                  <Label htmlFor={`docPubName-${idx}`} className="text-xs">
                    Book / Publication Name
                  </Label>
                  <Input
                    id={`docPubName-${idx}`}
                    disabled={!canEdit}
                    value={pub.name}
                    onChange={(e) => updatePublicationRow(idx, "name", e.target.value)}
                    placeholder="e.g., Clinical Guide to Preventive Cardiology"
                    className="bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`docPubLink-${idx}`} className="text-xs">
                    Amazon / Website Link
                  </Label>
                  <Input
                    id={`docPubLink-${idx}`}
                    type="url"
                    disabled={!canEdit}
                    value={pub.link}
                    onChange={(e) => updatePublicationRow(idx, "link", e.target.value)}
                    placeholder="https://www.amazon.in/..."
                    className="bg-white"
                  />
                </div>

                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removePublicationRow(idx)}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Remove publication ${idx + 1}`}
                  >
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Section 6: Available for Collaboration */}
      <Card id="doc-sec-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-5 w-5 text-royal-600" />
            Section 6: Available for Collaboration
          </CardTitle>
          <CardDescription>
            Indicate whether you welcome speaking engagements, media features, or medical camps.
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
              <Label>Select Collaboration Types (Multi-Select)</Label>
              <div className="flex flex-wrap gap-2">
                {DOCTOR_COLLABORATION_TYPES.map((option) => {
                  const checked = collaborationTypes.includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleCollaborationType(option)}
                      aria-pressed={checked}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        checked
                          ? "border-royal-600 bg-royal-600 text-white shadow-sm"
                          : "border-slate-300 bg-white text-slate-700 hover:border-royal-300"
                      }`}
                    >
                      {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section 7: Public Contact & Social Links */}
      <Card id="doc-sec-7">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="h-5 w-5 text-royal-600" />
            Section 7: Public Contact &amp; Social Links
          </CardTitle>
          <CardDescription>
            Optional public inquiry channels displayed in accordance with your BizNexpedia account plan policy.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docPublicPhone">Public Phone (Optional)</Label>
              <div className="flex gap-2">
                <select
                  aria-label="Country code"
                  disabled={!canEdit}
                  value={publicPhoneCountryCode}
                  onChange={(e) => setPublicPhoneCountryCode(e.target.value)}
                  className="h-10 w-24 rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  {PHONE_COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <Input
                  id="docPublicPhone"
                  disabled={!canEdit}
                  value={publicPhone}
                  onChange={(e) => setPublicPhone(e.target.value)}
                  placeholder="9876543210"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docEmail">Email (Optional)</Label>
              <Input
                id="docEmail"
                type="email"
                disabled={!canEdit}
                value={publicEmail}
                onChange={(e) => setPublicEmail(e.target.value)}
                placeholder="doctor@clinic.in"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docWhatsapp">WhatsApp (Optional)</Label>
              <Input
                id="docWhatsapp"
                disabled={!canEdit}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+919876543210 or https://wa.me/..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docWebsite">Website (Optional)</Label>
              <Input
                id="docWebsite"
                type="url"
                disabled={!canEdit}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://drananya.in"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="docInstagram">Instagram (Optional)</Label>
              <Input
                id="docInstagram"
                type="url"
                disabled={!canEdit}
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="https://instagram.com/..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docLinkedin">LinkedIn (Optional)</Label>
              <Input
                id="docLinkedin"
                type="url"
                disabled={!canEdit}
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="https://linkedin.com/in/..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docYoutube">YouTube (Optional)</Label>
              <Input
                id="docYoutube"
                type="url"
                disabled={!canEdit}
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                placeholder="https://youtube.com/@..."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 8: Declaration & Submission */}
      <Card id="doc-sec-8">
        <CardHeader>
          <CardTitle>Section 8: Declaration &amp; Submission</CardTitle>
          <CardDescription>
            Save incomplete drafts at any time. Accept the declaration before submitting for editorial review.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-navy-900">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={declarationAccepted}
              onChange={(e) => setDeclarationAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-royal-600 focus:ring-royal-600"
            />
            <span className="leading-relaxed">
              {DOCTOR_DECLARATION_TEXT}
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handlePreviewProfile()}
                disabled={saving || submitting || uploadingPhoto}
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
                  disabled={saving || submitting || uploadingPhoto}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {isStagedEdit ? "Save Changes" : "Save Draft"}
                </Button>
                <Button
                  type="button"
                  variant="royal"
                  onClick={handleSubmitForReview}
                  disabled={saving || submitting || uploadingPhoto}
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
