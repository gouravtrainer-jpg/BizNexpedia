"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  ImageIcon,
  Loader2,
  Plus,
  Save,
  Send,
  Trash2,
  Upload,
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
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { getCategoryMetaBySlug } from "@/lib/data/categories";
import { DoctorProfileForm } from "@/components/forms/doctor-profile-form";
import { IndividualProfileForm } from "@/components/forms/individual-profile-form";
import { BrandProfileForm } from "@/components/forms/brand-profile-form";
import { IacProfileForm } from "@/components/forms/iac-profile-form";
import { WkaProfileForm } from "@/components/forms/wka-profile-form";
import { CoverBannerInstructions } from "@/components/forms/cover-banner-hint";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EditorialStatusBadge } from "@/components/shared/status-badges";
import type {
  Category,
  CategoryField,
  CorrectionNote,
  Profile,
  ProfileEditRequestRecord,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

interface EditorProps {
  categories: Category[];
  categoryFields: CategoryField[];
  initialCategorySlug?: string;
  initialProfile?: Profile | null;
  initialFieldValues?: Record<string, unknown>;
  initialSections?: ProfileSection[];
  initialMedia?: ProfileMedia[];
  correctionNotes?: CorrectionNote[];
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
  lastVerifiedDate?: string | null;
}

export function DynamicProfileEditor({
  categories,
  categoryFields,
  initialCategorySlug,
  initialProfile,
  initialFieldValues = {},
  initialSections = [],
  initialMedia = [],
  correctionNotes = [],
  latestEditRequest = null,
  editRequestHistory = [],
  lastVerifiedDate = null,
}: EditorProps) {
  const router = useRouter();
  const isEditing = Boolean(initialProfile);

  const dbDoctorCategory = useMemo(
    () => categories.find((c) => c.slug === "doctor") ?? null,
    [categories]
  );
  const dbIacCategory = useMemo(
    () => categories.find((c) => c.slug === "iac") ?? null,
    [categories]
  );
  const dbWkaCategory = useMemo(
    () => categories.find((c) => c.slug === "wka") ?? null,
    [categories]
  );

  const effectiveCategories = useMemo(() => {
    const next = [...categories];
    if (!dbDoctorCategory) {
      const doctorMeta = getCategoryMetaBySlug("doctor");
      if (doctorMeta) next.push({ id: "__doctor_pending_migration__", ...doctorMeta });
    }
    if (!dbIacCategory) {
      const iacMeta = getCategoryMetaBySlug("iac");
      if (iacMeta) next.push({ id: "__iac_pending_migration__", ...iacMeta });
    }
    if (!dbWkaCategory) {
      const wkaMeta = getCategoryMetaBySlug("wka");
      if (wkaMeta) next.push({ id: "__wka_pending_migration__", ...wkaMeta });
    }
    return next;
  }, [categories, dbDoctorCategory, dbIacCategory, dbWkaCategory]);

  const defaultCat =
    effectiveCategories.find((c) => c.id === initialProfile?.category_id) ??
    effectiveCategories.find((c) => c.slug === initialCategorySlug) ??
    effectiveCategories[0];

  const [profileId, setProfileId] = useState<string | null>(initialProfile?.id ?? null);
  const [categoryId, setCategoryId] = useState<string>(defaultCat?.id ?? "");
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [tagline, setTagline] = useState(initialProfile?.tagline ?? "");
  const [primaryIndustryOrRole, setPrimaryIndustryOrRole] = useState(
    initialProfile?.primary_industry_or_role ?? ""
  );
  const [establishedYear, setEstablishedYear] = useState<string>(
    initialProfile?.established_year ? String(initialProfile.established_year) : ""
  );
  const [overview, setOverview] = useState(initialProfile?.overview ?? "");
  const [description, setDescription] = useState(initialProfile?.description ?? "");

  // Location & Contact (India-first)
  const [addressLine1, setAddressLine1] = useState(initialProfile?.address_line1 ?? "");
  const [addressLine2, setAddressLine2] = useState(initialProfile?.address_line2 ?? "");
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [district, setDistrict] = useState(initialProfile?.district ?? "");
  const [state, setState] = useState(initialProfile?.state ?? "Maharashtra");
  const [pinCode, setPinCode] = useState(initialProfile?.pin_code ?? "");
  const [country, setCountry] = useState(initialProfile?.country ?? "India");

  const [publicEmail, setPublicEmail] = useState(initialProfile?.public_email ?? "");
  const [publicPhoneCountryCode, setPublicPhoneCountryCode] = useState(
    initialProfile?.public_phone_country_code ?? "+91"
  );
  const [publicPhone, setPublicPhone] = useState(initialProfile?.public_phone ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialProfile?.website_url ?? "");
  const [socialLinks, setSocialLinks] = useState({
    linkedin: initialProfile?.social_links?.linkedin ?? "",
    facebook: initialProfile?.social_links?.facebook ?? "",
    x: initialProfile?.social_links?.x ?? "",
    instagram: initialProfile?.social_links?.instagram ?? "",
    youtube: initialProfile?.social_links?.youtube ?? "",
    whatsapp: initialProfile?.social_links?.whatsapp ?? "",
    google_maps: initialProfile?.social_links?.google_maps ?? "",
  });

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
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaSuccess, setMediaSuccess] = useState<string | null>(null);
  const [logoPreviewBroken, setLogoPreviewBroken] = useState(false);
  const [coverPreviewBroken, setCoverPreviewBroken] = useState(false);

  // Dynamic category field values keyed by field_key
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>(initialFieldValues);
  const [sections, setSections] = useState<
    { section_type: string; title: string; content: string; sort_order: number; is_visible: boolean }[]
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
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPurpose, setUploadingPurpose] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [fetchedCityOptions, setFetchedCityOptions] = useState<string[]>([]);
  const [queriedCityOptions, setQueriedCityOptions] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [citiesUnavailableMessage, setCitiesUnavailableMessage] = useState<string | null>(null);

  const isIndiaLocation = isIndiaCountry(country);
  const indiaStateOptions = useMemo(
    () => getIndiaStatesAndUts().map((s) => s.name),
    []
  );
  const indiaDistrictOptions = useMemo(
    () => (isIndiaLocation ? getIndiaDistrictsForState(state).map((d) => d.name) : []),
    [isIndiaLocation, state]
  );
  const indiaCitySeedOptions = useMemo(
    () => (isIndiaLocation ? getIndiaCitySeedOptions(state, district) : []),
    [district, isIndiaLocation, state]
  );
  const cityOptions = useMemo(() => {
    if (!isIndiaLocation) return [];
    const merged = new Map<string, string>();
    for (const item of [...indiaCitySeedOptions, ...fetchedCityOptions, ...queriedCityOptions]) {
      const normalized = item.trim();
      if (!normalized) continue;
      const key = normalized.toLowerCase();
      if (!merged.has(key)) {
        merged.set(key, normalized);
      }
    }
    return Array.from(merged.values());
  }, [fetchedCityOptions, indiaCitySeedOptions, isIndiaLocation, queriedCityOptions]);

  useEffect(() => {
    if (!isIndiaLocation || (!state.trim() && !district.trim())) {
      setFetchedCityOptions([]);
      setQueriedCityOptions([]);
      setCitiesLoading(false);
      setCitiesUnavailableMessage(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCitiesLoading(true);
      setCitiesUnavailableMessage(null);
      try {
        const params = new URLSearchParams({
          type: "cities",
          country: country || "India",
          state: state.trim(),
          district: district.trim(),
          limit: "400",
        });
        const res = await fetch(`/api/locations?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error("Location lookup failed");
        }
        const json = (await res.json()) as { items?: string[] };
        if (!controller.signal.aborted) {
          setFetchedCityOptions(Array.isArray(json.items) ? json.items : []);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setFetchedCityOptions([]);
          setCitiesUnavailableMessage(
            "Extended city list unavailable — showing core suggestions or enter manually."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setCitiesLoading(false);
        }
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [country, district, isIndiaLocation, state]);

  useEffect(() => {
    const cleanCityQuery = city.trim();
    if (!isIndiaLocation || !state.trim() || cleanCityQuery.length < 2) {
      setQueriedCityOptions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          type: "cities",
          country: country || "India",
          state: state.trim(),
          district: district.trim(),
          q: cleanCityQuery,
          limit: "150",
        });
        const res = await fetch(`/api/locations?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as { items?: string[] };
        if (!controller.signal.aborted && Array.isArray(json.items)) {
          setQueriedCityOptions(json.items);
        }
      } catch {
        // Non-fatal; base suggestions & manual entry stay active
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [city, country, district, isIndiaLocation, state]);

  function handleCountryChange(nextCountry: string) {
    const wasIndia = isIndiaCountry(country);
    const willBeIndia = isIndiaCountry(nextCountry);
    setCountry(nextCountry);

    if (wasIndia && !willBeIndia) {
      setState("");
      setDistrict("");
      setCity("");
    } else if (!wasIndia && willBeIndia && !state.trim()) {
      setState("Maharashtra");
      setDistrict("");
      setCity("");
    }
  }

  function handleStateChange(nextState: string) {
    if (nextState.trim().toLowerCase() !== state.trim().toLowerCase()) {
      setDistrict("");
      setCity("");
    }
    setState(nextState);
  }

  function handleDistrictChange(nextDistrict: string) {
    if (nextDistrict.trim().toLowerCase() !== district.trim().toLowerCase()) {
      setCity("");
    }
    setDistrict(nextDistrict);
  }

  const selectedCategory = effectiveCategories.find((c) => c.id === categoryId);
  const activeFields = categoryFields
    .filter((f) => f.category_id === categoryId)
    .sort((a, b) => a.sort_order - b.sort_order);

  const editStatus = initialProfile
    ? resolveContributorProfileEditStatus(initialProfile.editorial_status, latestEditRequest)
    : null;
  const isStagedEdit = Boolean(editStatus?.isStagedEdit);
  const canEdit = !initialProfile || Boolean(editStatus?.canEdit);

  const parsedYear = Number(establishedYear);
  const payload = {
    categoryId,
    displayName,
    tagline,
    overview,
    description,
    primaryIndustryOrRole,
    establishedYear:
      establishedYear && Number.isInteger(parsedYear) ? parsedYear : null,
    addressLine1,
    addressLine2,
    city,
    district,
    state,
    pinCode,
    country,
    publicEmail,
    publicPhoneCountryCode,
    publicPhone,
    websiteUrl,
    socialLinks,
    logoUrl,
    coverUrl,
    seoTitle,
    seoDescription,
    fieldValues,
    sections,
    ...(isStagedEdit ? { stagedMedia: galleryMedia } : {}),
  };

  async function parseApiResponse(res: Response) {
    const rawText = await res.text();
    let parsed: {
      error?: string;
      issues?: {
        fieldErrors?: Record<string, string[] | undefined>;
        formErrors?: string[];
      };
      [key: string]: unknown;
    } = {};

    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = {
          error: `Server returned non-JSON response (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}).`,
        };
      }
    }

    if (!res.ok) {
      const fieldMessages = Object.entries(parsed.issues?.fieldErrors ?? {})
        .flatMap(([field, msgs]) =>
          (msgs ?? []).map((msg) => `${field}: ${msg}`)
        )
        .filter(Boolean);
      const formMessages = (parsed.issues?.formErrors ?? []).filter(Boolean);
      const detailText = [...fieldMessages, ...formMessages].join(" | ");
      const baseError =
        parsed.error ||
        `Request failed with HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`;
      return {
        ok: false as const,
        data: parsed,
        message: detailText ? `${baseError} — ${detailText}` : baseError,
      };
    }

    return { ok: true as const, data: parsed, message: "" };
  }

  // Debounced autosave for existing editable drafts
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!profileId || !canEdit || !displayName.trim() || !city.trim() || !state.trim()) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setAutosaveStatus("Saving...");
        const res = await fetch(`/api/profiles/${profileId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          setAutosaveStatus("Draft autosaved");
        } else {
          setAutosaveStatus("");
        }
      } catch {
        setAutosaveStatus("");
      }
    }, 2500);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displayName,
    tagline,
    overview,
    description,
    primaryIndustryOrRole,
    city,
    state,
    pinCode,
    websiteUrl,
    logoUrl,
    coverUrl,
    fieldValues,
    sections,
  ]);

  async function uploadFileToServer(
    file: File,
    purpose: "logo" | "cover" | "gallery",
    targetProfileId: string
  ) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("purpose", purpose);
    fd.append("profileId", targetProfileId);

    const res = await fetch("/api/upload", {
      method: "POST",
      credentials: "same-origin",
      body: fd,
    });
    const parsed = await parseApiResponse(res);
    if (!parsed.ok) {
      console.error("[Media Upload] API error:", {
        purpose,
        status: res.status,
        response: parsed.data,
      });
      throw new Error(parsed.message || "Image upload failed");
    }

    return parsed.data as {
      bucket: string;
      storagePath: string;
      publicUrl: string;
      media?: ProfileMedia;
    };
  }

  function validateImageFile(file: File): string | null {
    const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
    const maxBytes = 5 * 1024 * 1024;
    if (!allowedMimes.has(file.type)) {
      return `Unsupported file type (${file.type || "unknown"}). Please upload PNG, JPEG, or WebP.`;
    }
    if (file.size <= 0) {
      return "Selected file is empty.";
    }
    if (file.size > maxBytes) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      return `File size (${sizeMb} MB) exceeds the 5 MB limit.`;
    }
    return null;
  }

  async function flushStagedUploads(targetProfileId: string) {
    let nextLogoUrl = logoUrl;
    let nextCoverUrl = coverUrl;

    if (pendingLogo) {
      const uploaded = await uploadFileToServer(pendingLogo.file, "logo", targetProfileId);
      URL.revokeObjectURL(pendingLogo.previewUrl);
      setPendingLogo(null);
      nextLogoUrl = String(uploaded.publicUrl ?? "");
      setLogoUrl(nextLogoUrl);
      setLogoPreviewBroken(false);
    }

    if (pendingCover) {
      const uploaded = await uploadFileToServer(pendingCover.file, "cover", targetProfileId);
      URL.revokeObjectURL(pendingCover.previewUrl);
      setPendingCover(null);
      nextCoverUrl = String(uploaded.publicUrl ?? "");
      setCoverUrl(nextCoverUrl);
      setCoverPreviewBroken(false);
    }

    if (pendingGallery.length > 0) {
      const stagedItems = [...pendingGallery];
      const uploadedItems: ProfileMedia[] = [];
      for (const item of stagedItems) {
        const uploaded = await uploadFileToServer(item.file, "gallery", targetProfileId);
        URL.revokeObjectURL(item.previewUrl);
        if (uploaded.media) {
          uploadedItems.push(uploaded.media);
        }
      }
      setPendingGallery([]);
      if (uploadedItems.length > 0) {
        setGalleryMedia((prev) => [...prev, ...uploadedItems]);
      }
    }

    return { nextLogoUrl, nextCoverUrl };
  }

  async function saveDraft(options?: { skipRedirect?: boolean }): Promise<string | null> {
    setErrorMsg(null);
    setSuccessMsg(null);
    setMediaError(null);
    setSaving(true);
    try {
      const endpoint = profileId ? `/api/profiles/${profileId}` : "/api/profiles";
      const method = profileId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        console.error("[Save Draft] API error:", {
          endpoint,
          method,
          status: res.status,
          response: parsed.data,
        });
        setErrorMsg(parsed.message);
        return null;
      }

      const savedId = (parsed.data.profile as { id?: string } | undefined)?.id ?? "";
      if (savedId && (pendingLogo || pendingCover || pendingGallery.length > 0)) {
        try {
          setUploadingPurpose("staged");
          await flushStagedUploads(savedId);
        } catch (uploadErr) {
          console.error("[Save Draft] Staged media upload error:", uploadErr);
          const msg =
            uploadErr instanceof Error ? uploadErr.message : "Failed to upload staged media.";
          setMediaError(msg);
          setErrorMsg(`Draft created, but media upload failed: ${msg}`);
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
      setSuccessMsg("Profile draft saved successfully.");
      setAutosaveStatus("Saved");
      return savedId;
    } catch (err) {
      console.error("[Save Draft] Unexpected error:", err);
      setErrorMsg(
        err instanceof Error
          ? `Failed to save draft: ${err.message}`
          : "Unexpected error while saving draft."
      );
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitForReview() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const activeId = await saveDraft({ skipRedirect: true });
      const targetId = activeId ?? profileId;
      if (!targetId) {
        setSubmitting(false);
        return;
      }

      const res = await fetch(`/api/profiles/${targetId}/submit`, {
        method: "POST",
        credentials: "same-origin",
      });
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        console.error("[Submit Profile] API error:", {
          status: res.status,
          response: parsed.data,
        });
        setErrorMsg(parsed.message || "Submission failed.");
        return;
      }

      setSuccessMsg(
        `Submitted for editorial review (Revision #${parsed.data.revisionNumber}).`
      );
      router.push(`/dashboard/profiles`);
      router.refresh();
    } catch (err) {
      console.error("[Submit Profile] Unexpected error:", err);
      setErrorMsg(
        err instanceof Error
          ? `Failed to submit profile for review: ${err.message}`
          : "Failed to submit profile for review."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMediaUpload(
    file: File | undefined,
    purpose: "logo" | "cover" | "gallery"
  ) {
    if (!file) return;
    setErrorMsg(null);
    setMediaError(null);
    setMediaSuccess(null);

    const validationErr = validateImageFile(file);
    if (validationErr) {
      setMediaError(validationErr);
      return;
    }

    let targetProfileId = profileId;
    if (!targetProfileId) {
      const canCreateDraftNow =
        Boolean(categoryId) &&
        displayName.trim().length >= 2 &&
        city.trim().length >= 1 &&
        state.trim().length >= 1;

      if (canCreateDraftNow) {
        targetProfileId = await saveDraft({ skipRedirect: true });
      }
    }

    if (!targetProfileId) {
      const previewUrl = URL.createObjectURL(file);
      if (purpose === "logo") {
        if (pendingLogo) URL.revokeObjectURL(pendingLogo.previewUrl);
        setPendingLogo({ file, previewUrl });
        setLogoPreviewBroken(false);
        setMediaSuccess("Logo image staged. It will upload automatically when you click Save Draft.");
      } else if (purpose === "cover") {
        if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
        setPendingCover({ file, previewUrl });
        setCoverPreviewBroken(false);
        setMediaSuccess("Cover image staged. It will upload automatically when you click Save Draft.");
      } else {
        setPendingGallery((prev) => [
          ...prev,
          { localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file, previewUrl },
        ]);
        setMediaSuccess("Gallery photo staged. It will upload automatically when you click Save Draft.");
      }
      return;
    }

    setUploadingPurpose(purpose);
    try {
      const data = await uploadFileToServer(file, purpose, targetProfileId);
      if (purpose === "logo") {
        if (pendingLogo) {
          URL.revokeObjectURL(pendingLogo.previewUrl);
          setPendingLogo(null);
        }
        setLogoUrl(String(data.publicUrl ?? ""));
        setLogoPreviewBroken(false);
        setMediaSuccess("Profile logo uploaded and saved.");
      } else if (purpose === "cover") {
        if (pendingCover) {
          URL.revokeObjectURL(pendingCover.previewUrl);
          setPendingCover(null);
        }
        setCoverUrl(String(data.publicUrl ?? ""));
        setCoverPreviewBroken(false);
        setMediaSuccess("Cover banner uploaded and saved.");
      } else if (purpose === "gallery" && data.media) {
        setGalleryMedia((prev) => [...prev, data.media as ProfileMedia]);
        setMediaSuccess("Gallery photo uploaded.");
      }
    } catch (err) {
      console.error("[Media Upload] Unexpected error:", err);
      const message =
        err instanceof Error ? err.message : "Image upload failed.";
      setMediaError(message);
      setErrorMsg(message);
    } finally {
      setUploadingPurpose(null);
    }
  }

  async function handleRemoveLogo() {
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
        body: JSON.stringify({ ...payload, logoUrl: "" }),
      }).catch((err) => console.error("[Remove Logo] PATCH error:", err));
    }
  }

  async function handleRemoveCover() {
    setMediaError(null);
    setMediaSuccess(null);
    if (pendingCover) {
      URL.revokeObjectURL(pendingCover.previewUrl);
      setPendingCover(null);
    }
    setCoverUrl("");
    setCoverPreviewBroken(false);
    if (profileId) {
      await fetch(`/api/profiles/${profileId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, coverUrl: "" }),
      }).catch((err) => console.error("[Remove Cover] PATCH error:", err));
    }
  }

  function handleRemoveStagedGallery(localId: string) {
    setPendingGallery((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.localId !== localId);
    });
  }

  async function handleDeleteUploadedGallery(mediaId: string) {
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
        body: JSON.stringify({ ...payload, stagedMedia: nextGallery }),
      }).catch((err) => console.error("[Staged Delete Gallery] PATCH error:", err));
      setMediaSuccess("Gallery photo removed from pending update draft.");
      return;
    }
    setDeletingMediaId(mediaId);
    try {
      const res = await fetch(
        `/api/upload?mediaId=${encodeURIComponent(mediaId)}&profileId=${encodeURIComponent(profileId)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );
      const parsed = await parseApiResponse(res);
      if (!parsed.ok) {
        console.error("[Delete Gallery] API error:", parsed.data);
        setMediaError(parsed.message || "Failed to delete gallery photo.");
        return;
      }
      setGalleryMedia((prev) => prev.filter((m) => m.id !== mediaId));
      setMediaSuccess("Gallery photo removed.");
    } catch (err) {
      console.error("[Delete Gallery] Error:", err);
      setMediaError(err instanceof Error ? err.message : "Failed to delete gallery photo.");
    } finally {
      setDeletingMediaId(null);
    }
  }

  function updateDynamicField(key: string, val: unknown) {
    setFieldValues((prev) => ({ ...prev, [key]: val }));
  }

  if (selectedCategory?.slug === "doctor") {
    return (
      <DoctorProfileForm
        categories={effectiveCategories}
        doctorCategoryId={selectedCategory.id}
        doctorCategoryInDb={Boolean(dbDoctorCategory)}
        onSelectCategoryId={(nextId) => setCategoryId(nextId)}
        initialProfile={initialProfile}
        initialFieldValues={initialFieldValues}
        correctionNotes={correctionNotes}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
      />
    );
  }

  if (selectedCategory?.slug === "individual") {
    const enhancementFieldsInDb = activeFields.some(
      (f) => f.field_key === "professional_category"
    );
    return (
      <IndividualProfileForm
        categories={effectiveCategories}
        individualCategoryId={selectedCategory.id}
        enhancementFieldsInDb={enhancementFieldsInDb}
        onSelectCategoryId={(nextId) => setCategoryId(nextId)}
        initialProfile={initialProfile}
        initialFieldValues={initialFieldValues}
        initialSections={initialSections}
        initialMedia={initialMedia}
        correctionNotes={correctionNotes}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
      />
    );
  }

  if (selectedCategory?.slug === "brand") {
    const enhancementFieldsInDb = activeFields.some(
      (f) => f.field_key === "legal_company_name"
    );
    return (
      <BrandProfileForm
        categories={effectiveCategories}
        brandCategoryId={selectedCategory.id}
        enhancementFieldsInDb={enhancementFieldsInDb}
        onSelectCategoryId={(nextId) => setCategoryId(nextId)}
        initialProfile={initialProfile}
        initialFieldValues={initialFieldValues}
        initialSections={initialSections}
        initialMedia={initialMedia}
        correctionNotes={correctionNotes}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
        lastVerifiedDate={lastVerifiedDate}
      />
    );
  }

  if (selectedCategory?.slug === "iac") {
    return (
      <IacProfileForm
        categories={effectiveCategories}
        iacCategoryId={selectedCategory.id}
        iacCategoryInDb={Boolean(dbIacCategory)}
        onSelectCategoryId={(nextId) => setCategoryId(nextId)}
        initialProfile={initialProfile}
        initialFieldValues={initialFieldValues}
        initialSections={initialSections}
        correctionNotes={correctionNotes}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
      />
    );
  }

  if (selectedCategory?.slug === "wka") {
    return (
      <WkaProfileForm
        categories={effectiveCategories}
        wkaCategoryId={selectedCategory.id}
        wkaCategoryInDb={Boolean(dbWkaCategory)}
        onSelectCategoryId={(nextId) => setCategoryId(nextId)}
        initialProfile={initialProfile}
        initialFieldValues={initialFieldValues}
        initialSections={initialSections}
        correctionNotes={correctionNotes}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header status bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {isEditing ? `Edit: ${initialProfile?.display_name}` : "Create New Profile"}
            </h1>
            {initialProfile && (
              <>
                <Badge variant="outline">{initialProfile.biznex_id}</Badge>
                <EditorialStatusBadge status={initialProfile.editorial_status} />
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {autosaveStatus
              ? autosaveStatus
              : "Complete required fields, preview your entry, and submit for editorial review."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {profileId && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/profiles/${profileId}/preview`}>
                <Eye className="h-4 w-4" /> Preview
              </Link>
            </Button>
          )}
          {canEdit && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void saveDraft()}
                disabled={saving || submitting}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isStagedEdit ? "Save Changes" : "Save Draft"}
              </Button>
              <Button
                type="button"
                variant="royal"
                size="sm"
                onClick={handleSubmitForReview}
                disabled={saving || submitting}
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

      {/* Correction notes alert when reviewer requested changes */}
      {correctionNotes.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-amber-900">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Editorial Correction Notes
            </CardTitle>
            <CardDescription className="text-amber-800">
              Address the reviewer feedback below and click &ldquo;Resubmit for Review&rdquo;.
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

      {initialProfile?.editorial_status === "approved" && (
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-3 p-5">
            {editStatus?.isStagedEdit ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                <p className="font-semibold">
                  Your profile edit request has been approved. You can now update your profile and submit it for editorial review.
                </p>
                {latestEditRequest?.status === "changes_requested" &&
                  latestEditRequest.rejection_reason && (
                    <p className="mt-1 text-xs font-medium text-amber-900">
                      Additional feedback: {latestEditRequest.rejection_reason}
                    </p>
                  )}
                <p className="mt-1 text-xs text-emerald-800">
                  Your existing approved public profile remains live and protected until an Administrator reviews and approves these updates.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-900">
                {editStatus?.message ||
                  "This profile is currently approved. Use Request Profile Edit to request Administrator authorization."}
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

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {successMsg}
        </div>
      )}

      {/* 1. Category Selection */}
      <Card>
        <CardHeader>
          <CardTitle>1. Profile Category</CardTitle>
          <CardDescription>
            Fields adapt automatically based on the selected knowledge category.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="categoryId">Category</Label>
            <select
              id="categoryId"
              value={categoryId}
              disabled={(isEditing && !isStagedEdit) || !canEdit}
              onChange={(e) => setCategoryId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              {effectiveCategories.map((c) => (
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
                  ? `Annual listing fee: ${formatInrFromPaise(selectedCategory.default_plan_amount_paise)} / ${selectedCategory.validity_days} days (collected separately from editorial review).`
                  : "Exempt / Free category — no payment required for publication."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Core Profile Identity */}
      <Card>
        <CardHeader>
          <CardTitle>2. Core Identity & Encyclopedia Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="displayName">Official Name *</Label>
              <Input
                id="displayName"
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Infosys Foundation or Dr. Vikram Patel"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="primaryIndustryOrRole">Primary Industry / Profession</Label>
              <Input
                id="primaryIndustryOrRole"
                disabled={!canEdit}
                value={primaryIndustryOrRole}
                onChange={(e) => setPrimaryIndustryOrRole(e.target.value)}
                placeholder="e.g., Enterprise Software, Higher Education, Healthcare"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="tagline">Tagline / Subtitle</Label>
              <Input
                id="tagline"
                disabled={!canEdit}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Concise one-line identity statement"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="establishedYear">Founded / Active Since (Year)</Label>
              <Input
                id="establishedYear"
                type="number"
                disabled={!canEdit}
                value={establishedYear}
                onChange={(e) => setEstablishedYear(e.target.value)}
                placeholder="e.g., 2014"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="overview">Encyclopedia Overview *</Label>
            <Textarea
              id="overview"
              disabled={!canEdit}
              rows={3}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              placeholder="Neutral, factual summary displayed at the top of the public profile."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Detailed Profile Biography / History</Label>
            <Textarea
              id="description"
              disabled={!canEdit}
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Comprehensive background, mission, milestones, and public contributions."
            />
          </div>
        </CardContent>
      </Card>

      {/* 3. Dynamic Category-Specific Fields */}
      {activeFields.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>3. {selectedCategory?.singular_name} Specific Attributes</CardTitle>
            <CardDescription>
              Structured fields configured for {selectedCategory?.name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {activeFields.map((field) => {
              const rawVal = fieldValues[field.field_key];
              const strVal =
                Array.isArray(rawVal)
                  ? rawVal.join(", ")
                  : rawVal !== undefined && rawVal !== null
                  ? String(rawVal)
                  : "";

              return (
                <div
                  key={field.id}
                  className={
                    field.field_type === "textarea" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"
                  }
                >
                  <Label htmlFor={`cf-${field.field_key}`}>
                    {field.label} {field.is_required ? "*" : ""}
                  </Label>

                  {field.field_type === "textarea" ? (
                    <Textarea
                      id={`cf-${field.field_key}`}
                      disabled={!canEdit}
                      value={strVal}
                      placeholder={field.placeholder ?? ""}
                      onChange={(e) => updateDynamicField(field.field_key, e.target.value)}
                    />
                  ) : field.field_type === "select" ? (
                    <select
                      id={`cf-${field.field_key}`}
                      disabled={!canEdit}
                      value={strVal}
                      onChange={(e) => updateDynamicField(field.field_key, e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      <option value="">{field.placeholder || "Select an option"}</option>
                      {(field.options_json ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.field_type === "tags" ? (
                    <Input
                      id={`cf-${field.field_key}`}
                      disabled={!canEdit}
                      value={strVal}
                      placeholder={field.placeholder ?? "Comma-separated tags"}
                      onChange={(e) =>
                        updateDynamicField(
                          field.field_key,
                          e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean)
                        )
                      }
                    />
                  ) : (
                    <Input
                      id={`cf-${field.field_key}`}
                      disabled={!canEdit}
                      type={field.field_type === "number" || field.field_type === "year" ? "number" : "text"}
                      value={strVal}
                      placeholder={field.placeholder ?? ""}
                      onChange={(e) => updateDynamicField(field.field_key, e.target.value)}
                    />
                  )}

                  {field.help_text && (
                    <p className="text-xs text-slate-500">{field.help_text}</p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* 4. India-First Location & Public Contact */}
      <Card>
        <CardHeader>
          <CardTitle>4. Location & Public Contact</CardTitle>
          <CardDescription>
            Select a location from searchable suggestions or enter it manually. Changing State / UT updates available districts and cities cleanly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Country */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="country">Country *</Label>
              <SearchableCombobox
                id="country"
                disabled={!canEdit}
                value={country}
                onChange={handleCountryChange}
                options={[...SUPPORTED_COUNTRIES]}
                placeholder="Select or enter country"
                emptyMessage="Type any country name to use manual entry."
              />
            </div>
          </div>

          {/* State / UT & District */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="state">State / UT *</Label>
              <SearchableCombobox
                id="state"
                disabled={!canEdit}
                value={state}
                onChange={handleStateChange}
                options={isIndiaLocation ? indiaStateOptions : []}
                placeholder={
                  isIndiaLocation
                    ? "Search Indian State or UT, or enter manually"
                    : "Enter state, province, or region"
                }
                emptyMessage={
                  isIndiaLocation
                    ? "No matching State / UT — keep typing to enter manually."
                    : "Enter your state, province, or region manually."
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="district">District</Label>
              <SearchableCombobox
                id="district"
                disabled={!canEdit}
                value={district}
                onChange={handleDistrictChange}
                options={indiaDistrictOptions}
                placeholder={
                  isIndiaLocation
                    ? state.trim()
                      ? `Search district in ${state.trim()} or enter manually`
                      : "Select a State / UT first or enter district manually"
                    : "Enter district or county (optional)"
                }
                emptyMessage={
                  isIndiaLocation
                    ? "No matching district — you can still enter your district manually."
                    : "Enter international district or county manually."
                }
              />
            </div>
          </div>

          {/* City & Postal Code */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="city">City *</Label>
              <SearchableCombobox
                id="city"
                disabled={!canEdit}
                value={city}
                onChange={setCity}
                options={isIndiaLocation ? cityOptions : []}
                loading={isIndiaLocation && citiesLoading}
                unavailableMessage={isIndiaLocation ? citiesUnavailableMessage : null}
                placeholder={
                  isIndiaLocation
                    ? district.trim()
                      ? `Search city/town in ${district.trim()} or enter manually`
                      : state.trim()
                      ? `Search cities in ${state.trim()} or enter manually`
                      : "Search city/town or enter manually"
                    : "Enter city or locality"
                }
                emptyMessage={
                  isIndiaLocation
                    ? "No matching city in dataset — type your city/town name manually."
                    : "Enter city or locality manually."
                }
              />
              <p className="text-[11px] text-slate-500">
                Select a location or enter it manually.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pinCode">PIN / Postal Code</Label>
              <Input
                id="pinCode"
                disabled={!canEdit}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder={isIndiaLocation ? "e.g., 440001" : "Postal / ZIP code"}
              />
            </div>
          </div>

          {/* Address Lines */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="addressLine1">Address Line 1</Label>
              <Input
                id="addressLine1"
                disabled={!canEdit}
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                placeholder="Building, street, campus"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addressLine2">Address Line 2 / Landmark</Label>
              <Input
                id="addressLine2"
                disabled={!canEdit}
                value={addressLine2}
                onChange={(e) => setAddressLine2(e.target.value)}
                placeholder="Area or sector"
              />
            </div>
          </div>

          {/* Public Contact Email & Phone */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="publicEmail">Public Contact Email</Label>
              <Input
                id="publicEmail"
                type="email"
                disabled={!canEdit}
                value={publicEmail}
                onChange={(e) => setPublicEmail(e.target.value)}
                placeholder="contact@domain.in"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="publicPhone">Public Phone</Label>
              <div className="flex gap-1.5">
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
                  id="publicPhone"
                  disabled={!canEdit}
                  value={publicPhone}
                  onChange={(e) => setPublicPhone(e.target.value)}
                  placeholder="9876543210"
                />
              </div>
            </div>
          </div>

          {/* Official Website */}
          <div className="space-y-1.5">
            <Label htmlFor="websiteUrl">Official Website</Label>
            <Input
              id="websiteUrl"
              disabled={!canEdit}
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://example.in"
            />
          </div>

          {/* Social Links (2 columns) */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>LinkedIn URL</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.linkedin}
                onChange={(e) => setSocialLinks((p) => ({ ...p, linkedin: e.target.value }))}
                placeholder="https://linkedin.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Facebook URL</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.facebook}
                onChange={(e) => setSocialLinks((p) => ({ ...p, facebook: e.target.value }))}
                placeholder="https://facebook.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>X (Twitter) URL</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.x}
                onChange={(e) => setSocialLinks((p) => ({ ...p, x: e.target.value }))}
                placeholder="https://x.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Instagram URL</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.instagram}
                onChange={(e) => setSocialLinks((p) => ({ ...p, instagram: e.target.value }))}
                placeholder="https://instagram.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>YouTube URL</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.youtube}
                onChange={(e) => setSocialLinks((p) => ({ ...p, youtube: e.target.value }))}
                placeholder="https://youtube.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>WhatsApp Number or Link (Premium Display)</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.whatsapp}
                onChange={(e) => setSocialLinks((p) => ({ ...p, whatsapp: e.target.value }))}
                placeholder="+919876543210 or https://wa.me/919876543210"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Google Maps Location URL (Premium Display)</Label>
              <Input
                disabled={!canEdit}
                value={socialLinks.google_maps}
                onChange={(e) => setSocialLinks((p) => ({ ...p, google_maps: e.target.value }))}
                placeholder="https://maps.google.com/?q=..."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5. Media & Visual Assets */}
      <Card>
        <CardHeader>
          <CardTitle>5. Logo, Cover & Gallery Media</CardTitle>
          <CardDescription>
            Supports PNG, JPEG, and WebP up to 5 MB per image. Upload local files or paste a valid https:// URL.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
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

          <div className="grid gap-5 sm:grid-cols-2">
            {/* Profile Logo / Avatar */}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <Label htmlFor="logoUrlInput">Profile Logo / Avatar</Label>
              <div className="flex items-center gap-3">
                <Input
                  id="logoUrlInput"
                  disabled={!canEdit || uploadingPurpose === "logo"}
                  value={logoUrl}
                  onChange={(e) => {
                    if (pendingLogo) {
                      URL.revokeObjectURL(pendingLogo.previewUrl);
                      setPendingLogo(null);
                    }
                    setLogoPreviewBroken(false);
                    setLogoUrl(e.target.value);
                  }}
                  placeholder="Uploaded URL or paste https://..."
                />
                {canEdit && (
                  <label
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-navy-800 hover:bg-slate-100 ${
                      uploadingPurpose === "logo" ? "pointer-events-none opacity-60" : "cursor-pointer"
                    }`}
                  >
                    {uploadingPurpose === "logo" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {uploadingPurpose === "logo"
                      ? "Uploading..."
                      : logoUrl || pendingLogo
                      ? "Replace"
                      : "Upload"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingPurpose === "logo"}
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.currentTarget.value = "";
                        void handleMediaUpload(selected, "logo");
                      }}
                    />
                  </label>
                )}
              </div>

              {(pendingLogo?.previewUrl || logoUrl.trim()) && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="flex items-center gap-3">
                    {logoPreviewBroken ? (
                      <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400">
                        <ImageIcon className="h-5 w-5" />
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendingLogo?.previewUrl || logoUrl.trim()}
                        alt="Profile logo preview"
                        onError={() => setLogoPreviewBroken(true)}
                        className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-cover"
                      />
                    )}
                    <div className="text-xs">
                      <p className="font-medium text-navy-900">
                        {pendingLogo ? pendingLogo.file.name : "Logo Preview"}
                      </p>
                      <p className="text-slate-500">
                        {pendingLogo
                          ? "Staged — uploads on Save Draft"
                          : logoPreviewBroken
                          ? "Could not load image from URL"
                          : "Ready"}
                      </p>
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRemoveLogo()}
                      aria-label="Remove logo"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <X className="h-4 w-4" />
                      Remove
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Cover Banner Image */}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <Label htmlFor="coverUrlInput">Cover Banner Image</Label>
              <CoverBannerInstructions />
              <div className="flex items-center gap-3">
                <Input
                  id="coverUrlInput"
                  disabled={!canEdit || uploadingPurpose === "cover"}
                  value={coverUrl}
                  onChange={(e) => {
                    if (pendingCover) {
                      URL.revokeObjectURL(pendingCover.previewUrl);
                      setPendingCover(null);
                    }
                    setCoverPreviewBroken(false);
                    setCoverUrl(e.target.value);
                  }}
                  placeholder="Uploaded URL or paste https://..."
                />
                {canEdit && (
                  <label
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-navy-800 hover:bg-slate-100 ${
                      uploadingPurpose === "cover" ? "pointer-events-none opacity-60" : "cursor-pointer"
                    }`}
                  >
                    {uploadingPurpose === "cover" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {uploadingPurpose === "cover"
                      ? "Uploading..."
                      : coverUrl || pendingCover
                      ? "Replace"
                      : "Upload"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingPurpose === "cover"}
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.currentTarget.value = "";
                        void handleMediaUpload(selected, "cover");
                      }}
                    />
                  </label>
                )}
              </div>

              {(pendingCover?.previewUrl || coverUrl.trim()) && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  {coverPreviewBroken ? (
                    <div className="flex h-24 w-full items-center justify-center rounded-md border border-slate-200 bg-white text-xs text-slate-500">
                      Could not load cover preview from URL
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pendingCover?.previewUrl || coverUrl.trim()}
                      alt="Cover banner preview"
                      onError={() => setCoverPreviewBroken(true)}
                      className="h-24 w-full rounded-md border border-slate-200 bg-white object-cover"
                    />
                  )}
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate text-slate-500">
                      {pendingCover
                        ? `${pendingCover.file.name} (Staged — uploads on Save Draft)`
                        : "Cover banner ready"}
                    </span>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleRemoveCover()}
                        aria-label="Remove cover banner"
                        className="h-7 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Gallery Images */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Gallery Images ({galleryMedia.length + pendingGallery.length})</Label>
              {canEdit && (
                <label
                  className={`inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-800 hover:bg-slate-50 ${
                    uploadingPurpose === "gallery" ? "pointer-events-none opacity-60" : "cursor-pointer"
                  }`}
                >
                  {uploadingPurpose === "gallery" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {uploadingPurpose === "gallery" ? "Uploading..." : "Add Gallery Photo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingPurpose === "gallery"}
                    className="hidden"
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      e.currentTarget.value = "";
                      void handleMediaUpload(selected, "gallery");
                    }}
                  />
                </label>
              )}
            </div>
            {(galleryMedia.length > 0 || pendingGallery.length > 0) && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {galleryMedia.map((m) => (
                  <div key={m.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={m.public_url}
                      alt={m.alt_text || "Gallery"}
                      className="h-28 w-full object-cover"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        disabled={deletingMediaId === m.id}
                        onClick={() => void handleDeleteUploadedGallery(m.id)}
                        aria-label={`Delete ${m.alt_text || "gallery image"}`}
                        className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-[11px] font-medium text-red-600 shadow-sm hover:bg-red-50 disabled:opacity-50"
                      >
                        {deletingMediaId === m.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        Delete
                      </button>
                    )}
                  </div>
                ))}
                {pendingGallery.map((item) => (
                  <div
                    key={item.localId}
                    className="relative overflow-hidden rounded-lg border border-dashed border-royal-300 bg-slate-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-28 w-full object-cover"
                    />
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-navy-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      Staged
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStagedGallery(item.localId)}
                        aria-label={`Remove ${item.file.name}`}
                        className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-[11px] font-medium text-red-600 shadow-sm hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 6. Rich Knowledge Sections */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>6. Additional Encyclopedia Sections</CardTitle>
            <CardDescription>
              Add structured sections such as Leadership, Awards, Research Output, or Milestones.
            </CardDescription>
          </div>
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
              <Plus className="h-4 w-4" /> Add Section
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {sections.length === 0 ? (
            <p className="text-sm text-slate-500">No additional sections added yet.</p>
          ) : (
            sections.map((sec, idx) => (
              <div key={idx} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Input
                    disabled={!canEdit}
                    value={sec.title}
                    placeholder="Section Heading (e.g., Awards & Recognition)"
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
                      aria-label="Remove section"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  )}
                </div>
                <Textarea
                  disabled={!canEdit}
                  rows={3}
                  value={sec.content}
                  placeholder="Detailed narrative or bulleted facts for this section..."
                  onChange={(e) => {
                    const next = [...sections];
                    next[idx] = { ...next[idx], content: e.target.value };
                    setSections(next);
                  }}
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* 7. SEO & Discovery Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>7. SEO &amp; Search Metadata</CardTitle>
          <CardDescription>
            Customize how this profile appears in Google search results and social previews.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="seoTitle">SEO Meta Title</Label>
            <Input
              id="seoTitle"
              disabled={!canEdit}
              value={seoTitle}
              maxLength={160}
              placeholder={displayName || "Custom search title"}
              onChange={(e) => setSeoTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seoDescription">SEO Meta Description</Label>
            <Textarea
              id="seoDescription"
              disabled={!canEdit}
              rows={2}
              value={seoDescription}
              maxLength={320}
              placeholder="Concise 150-character encyclopedia summary..."
              onChange={(e) => setSeoDescription(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
