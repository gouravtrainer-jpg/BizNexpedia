import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EditorialStatus,
  ProfileEditRequestRecord,
  ProfileEditRequestStatus,
  ProfileStagedSnapshot,
} from "@/types/database";

export const ACTIVE_EDIT_REQUEST_STATUSES: ProfileEditRequestStatus[] = [
  "pending",
  "approved",
  "submitted",
  "under_review",
  "changes_requested",
];

export const UNLOCKED_EDIT_REQUEST_STATUSES: ProfileEditRequestStatus[] = [
  "approved",
  "changes_requested",
];

export const SUBMITTED_REAPPROVAL_STATUSES: ProfileEditRequestStatus[] = [
  "submitted",
  "under_review",
];

export interface ProfileDiffItem {
  field: string;
  label: string;
  previousValue: string;
  updatedValue: string;
}

export interface ContributorProfileEditStatus {
  label:
    | "Approved – Editing Locked"
    | "Edit Request Pending"
    | "Edit Request Approved – Editing Unlocked"
    | "Changes Submitted – Awaiting Review"
    | "Edit Request Rejected"
    | "Editable Draft"
    | "Under Review – Editing Locked";
  variant: "neutral" | "royal" | "warning" | "success" | "danger";
  canEdit: boolean;
  isStagedEdit: boolean;
  canRequestEdit: boolean;
  canSubmitUpdate: boolean;
  message: string;
}

export function resolveContributorProfileEditStatus(
  editorialStatus: EditorialStatus,
  latestRequest?: Pick<
    ProfileEditRequestRecord,
    "id" | "status" | "rejection_reason" | "approved_at" | "submitted_at" | "updated_at"
  > | null
): ContributorProfileEditStatus {
  if (editorialStatus === "draft" || editorialStatus === "changes_requested") {
    return {
      label: "Editable Draft",
      variant: editorialStatus === "changes_requested" ? "warning" : "neutral",
      canEdit: true,
      isStagedEdit: false,
      canRequestEdit: false,
      canSubmitUpdate: false,
      message:
        editorialStatus === "changes_requested"
          ? "Address editorial feedback and resubmit your profile for review."
          : "Edit your draft and submit for editorial review when ready.",
    };
  }

  if (editorialStatus !== "approved") {
    return {
      label: "Under Review – Editing Locked",
      variant: "royal",
      canEdit: false,
      isStagedEdit: false,
      canRequestEdit: false,
      canSubmitUpdate: false,
      message: `This profile is currently ${editorialStatus.replace("_", " ")}. Editing is locked while editorial review is active.`,
    };
  }

  if (latestRequest) {
    if (latestRequest.status === "pending") {
      return {
        label: "Edit Request Pending",
        variant: "warning",
        canEdit: false,
        isStagedEdit: false,
        canRequestEdit: false,
        canSubmitUpdate: false,
        message:
          "Your edit authorization request is awaiting Administrator review. Normal editing stays locked until approved.",
      };
    }

    if (
      latestRequest.status === "approved" ||
      latestRequest.status === "changes_requested"
    ) {
      return {
        label: "Edit Request Approved – Editing Unlocked",
        variant: "success",
        canEdit: true,
        isStagedEdit: true,
        canRequestEdit: false,
        canSubmitUpdate: true,
        message:
          latestRequest.status === "changes_requested"
            ? `Additional changes requested: ${latestRequest.rejection_reason || "Review feedback and resubmit updated profile."}`
            : "Your profile edit request has been approved. You can now update your profile and submit it for editorial review.",
      };
    }

    if (
      latestRequest.status === "submitted" ||
      latestRequest.status === "under_review"
    ) {
      return {
        label: "Changes Submitted – Awaiting Review",
        variant: "royal",
        canEdit: false,
        isStagedEdit: false,
        canRequestEdit: false,
        canSubmitUpdate: false,
        message:
          "Your updated profile changes have been submitted for Admin reapproval. Editing is locked while your previous approved version stays live.",
      };
    }

    if (
      latestRequest.status === "rejected" ||
      latestRequest.status === "reapproval_rejected"
    ) {
      return {
        label: "Edit Request Rejected",
        variant: "danger",
        canEdit: false,
        isStagedEdit: false,
        canRequestEdit: true,
        canSubmitUpdate: false,
        message: latestRequest.rejection_reason
          ? `Edit request declined (${latestRequest.rejection_reason}). Your existing approved profile remains preserved.`
          : "Previous edit request was declined. Your existing approved profile remains preserved.",
      };
    }
  }

  return {
    label: "Approved – Editing Locked",
    variant: "success",
    canEdit: false,
    isStagedEdit: false,
    canRequestEdit: true,
    canSubmitUpdate: false,
    message:
      "This profile is currently approved. Use 'Request Profile Edit' to ask an Administrator to unlock editing safely.",
  };
}

export async function buildLiveProfileSnapshot(
  admin: SupabaseClient,
  profileId: string
): Promise<ProfileStagedSnapshot | null> {
  const [{ data: profile }, { data: fieldVals }, { data: sections }, { data: media }] =
    await Promise.all([
      admin
        .from("profiles")
        .select("*")
        .eq("id", profileId)
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("profile_field_values")
        .select("*, field:category_fields(field_key)")
        .eq("profile_id", profileId),
      admin
        .from("profile_sections")
        .select("*")
        .eq("profile_id", profileId)
        .order("sort_order"),
      admin
        .from("profile_media")
        .select("*")
        .eq("profile_id", profileId)
        .order("sort_order"),
    ]);

  if (!profile) return null;

  const fvMap: Record<string, unknown> = {};
  for (const row of fieldVals ?? []) {
    const fObj = Array.isArray((row as { field?: unknown }).field)
      ? (row as { field: Array<{ field_key?: string }> }).field[0]
      : (row as { field?: { field_key?: string } | null }).field;
    if (fObj?.field_key) {
      fvMap[fObj.field_key] = row.value_json ?? row.value_text ?? "";
    }
  }

  return {
    profile: {
      category_id: String(profile.category_id),
      display_name: String(profile.display_name ?? ""),
      tagline: String(profile.tagline ?? ""),
      overview: String(profile.overview ?? ""),
      description: String(profile.description ?? ""),
      primary_industry_or_role: String(profile.primary_industry_or_role ?? ""),
      established_year:
        profile.established_year !== null && profile.established_year !== undefined
          ? Number(profile.established_year)
          : null,
      address_line1: String(profile.address_line1 ?? ""),
      address_line2: String(profile.address_line2 ?? ""),
      city: String(profile.city ?? ""),
      district: String(profile.district ?? ""),
      state: String(profile.state ?? ""),
      pin_code: String(profile.pin_code ?? ""),
      country: String(profile.country ?? "India"),
      public_email: String(profile.public_email ?? ""),
      public_phone_country_code: String(profile.public_phone_country_code ?? "+91"),
      public_phone: String(profile.public_phone ?? ""),
      website_url: String(profile.website_url ?? ""),
      social_links: ((profile.social_links ?? {}) as Record<string, string>) || {},
      logo_url: String(profile.logo_url ?? ""),
      cover_url: String(profile.cover_url ?? ""),
      seo_title: String(profile.seo_title ?? ""),
      seo_description: String(profile.seo_description ?? ""),
    },
    fieldValues: fvMap,
    sections: (sections ?? []).map((s) => ({
      id: s.id,
      section_type: String(s.section_type ?? "custom"),
      title: String(s.title ?? ""),
      content: String(s.content ?? ""),
      metadata_json: ((s as { metadata_json?: Record<string, unknown> }).metadata_json ?? {}) as Record<
        string,
        unknown
      >,
      sort_order: Number(s.sort_order ?? 0),
      is_visible: Boolean(s.is_visible ?? true),
    })),
    media: (media ?? []).map((m) => ({
      id: String(m.id),
      profile_id: String(m.profile_id),
      media_type: (m.media_type as "logo" | "cover" | "gallery") ?? "gallery",
      storage_bucket: String(m.storage_bucket ?? "profile-media"),
      storage_path: String(m.storage_path ?? ""),
      public_url: String(m.public_url ?? ""),
      alt_text: String(m.alt_text ?? ""),
      sort_order: Number(m.sort_order ?? 0),
      mime_type: String(m.mime_type ?? "image/jpeg"),
      file_size_bytes: Number(m.file_size_bytes ?? 0),
    })),
  };
}

export function mergeUpsertInputIntoSnapshot(
  baseSnapshot: ProfileStagedSnapshot,
  input: {
    categoryId: string;
    displayName: string;
    tagline: string;
    overview: string;
    description: string;
    primaryIndustryOrRole: string;
    establishedYear?: number | null;
    addressLine1: string;
    addressLine2: string;
    city: string;
    district: string;
    state: string;
    pinCode: string;
    country: string;
    publicEmail?: string;
    publicPhoneCountryCode: string;
    publicPhone?: string;
    websiteUrl?: string;
    socialLinks: Record<string, string | undefined>;
    logoUrl?: string;
    coverUrl?: string;
    seoTitle?: string;
    seoDescription?: string;
    fieldValues?: Record<string, unknown>;
    sections: Array<{
      section_type: string;
      title: string;
      content: string;
      metadata_json?: Record<string, unknown>;
      sort_order?: number;
      is_visible: boolean;
    }>;
    stagedMedia?: ProfileStagedSnapshot["media"];
  }
): ProfileStagedSnapshot {
  const normalizedSocials: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.socialLinks ?? {})) {
    normalizedSocials[k] = typeof v === "string" ? v : "";
  }

  return {
    profile: {
      category_id: input.categoryId || baseSnapshot.profile.category_id,
      display_name: input.displayName,
      tagline: input.tagline,
      overview: input.overview,
      description: input.description,
      primary_industry_or_role: input.primaryIndustryOrRole,
      established_year: input.establishedYear ?? null,
      address_line1: input.addressLine1,
      address_line2: input.addressLine2,
      city: input.city,
      district: input.district,
      state: input.state,
      pin_code: input.pinCode,
      country: input.country,
      public_email: input.publicEmail ?? "",
      public_phone_country_code: input.publicPhoneCountryCode,
      public_phone: input.publicPhone ?? "",
      website_url: input.websiteUrl ?? "",
      social_links: normalizedSocials,
      logo_url: input.logoUrl ?? "",
      cover_url: input.coverUrl ?? "",
      seo_title: input.seoTitle || input.displayName,
      seo_description: input.seoDescription || input.tagline || input.overview.slice(0, 155),
    },
    fieldValues: {
      ...(baseSnapshot.fieldValues ?? {}),
      ...(input.fieldValues ?? {}),
    },
    sections: (input.sections ?? []).map((s, idx) => ({
      section_type: s.section_type,
      title: s.title,
      content: s.content,
      metadata_json: s.metadata_json ?? {},
      sort_order: s.sort_order ?? idx,
      is_visible: s.is_visible,
    })),
    media: input.stagedMedia ?? baseSnapshot.media ?? [],
  };
}

function formatDiffVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function computeProfileDiffs(
  previous: ProfileStagedSnapshot,
  updated: ProfileStagedSnapshot,
  categoryNames: Map<string, string> = new Map()
): ProfileDiffItem[] {
  const diffs: ProfileDiffItem[] = [];

  const scalarFields: Array<[keyof ProfileStagedSnapshot["profile"], string]> = [
    ["display_name", "Official Name"],
    ["tagline", "Tagline / Subtitle"],
    ["primary_industry_or_role", "Primary Industry / Role"],
    ["established_year", "Founded / Active Year"],
    ["overview", "Encyclopedia Overview"],
    ["description", "Detailed Biography"],
    ["address_line1", "Address Line 1"],
    ["address_line2", "Address Line 2"],
    ["city", "City"],
    ["district", "District"],
    ["state", "State / UT"],
    ["pin_code", "PIN / Postal Code"],
    ["country", "Country"],
    ["public_email", "Public Email"],
    ["public_phone_country_code", "Phone Code"],
    ["public_phone", "Public Phone"],
    ["website_url", "Website URL"],
    ["logo_url", "Logo / Avatar URL"],
    ["cover_url", "Cover Banner URL"],
    ["seo_title", "SEO Title"],
    ["seo_description", "SEO Description"],
  ];

  const prevCat = categoryNames.get(previous.profile.category_id) || previous.profile.category_id;
  const updCat = categoryNames.get(updated.profile.category_id) || updated.profile.category_id;
  if (previous.profile.category_id !== updated.profile.category_id) {
    diffs.push({
      field: "category_id",
      label: "Category",
      previousValue: prevCat,
      updatedValue: updCat,
    });
  }

  for (const [key, label] of scalarFields) {
    const a = formatDiffVal(previous.profile[key]);
    const b = formatDiffVal(updated.profile[key]);
    if (a !== b) {
      diffs.push({ field: String(key), label, previousValue: a, updatedValue: b });
    }
  }

  const socialKeys = Array.from(
    new Set([
      ...Object.keys(previous.profile.social_links ?? {}),
      ...Object.keys(updated.profile.social_links ?? {}),
    ])
  );
  for (const sk of socialKeys) {
    const a = formatDiffVal(previous.profile.social_links?.[sk] ?? "");
    const b = formatDiffVal(updated.profile.social_links?.[sk] ?? "");
    if (a !== b) {
      diffs.push({ field: `social.${sk}`, label: `Social (${sk})`, previousValue: a, updatedValue: b });
    }
  }

  const fvKeys = Array.from(
    new Set([
      ...Object.keys(previous.fieldValues ?? {}),
      ...Object.keys(updated.fieldValues ?? {}),
    ])
  );
  for (const fk of fvKeys) {
    const a = formatDiffVal(previous.fieldValues?.[fk]);
    const b = formatDiffVal(updated.fieldValues?.[fk]);
    if (a !== b) {
      diffs.push({ field: `field.${fk}`, label: `Attribute: ${fk}`, previousValue: a, updatedValue: b });
    }
  }

  const prevSecStr = (previous.sections ?? [])
    .map((s) => `${s.title}: ${s.content}`)
    .join(" | ");
  const updSecStr = (updated.sections ?? [])
    .map((s) => `${s.title}: ${s.content}`)
    .join(" | ");
  if (prevSecStr !== updSecStr) {
    diffs.push({
      field: "sections",
      label: "Custom Sections",
      previousValue: prevSecStr || `${previous.sections?.length ?? 0} section(s)`,
      updatedValue: updSecStr || `${updated.sections?.length ?? 0} section(s)`,
    });
  }

  const prevGallery = (previous.media ?? [])
    .filter((m) => m.media_type === "gallery")
    .map((m) => m.public_url)
    .join(", ");
  const updGallery = (updated.media ?? [])
    .filter((m) => m.media_type === "gallery")
    .map((m) => m.public_url)
    .join(", ");
  if (prevGallery !== updGallery) {
    diffs.push({
      field: "media",
      label: "Gallery Photos",
      previousValue: prevGallery || "None",
      updatedValue: updGallery || "None",
    });
  }

  return diffs;
}

export async function getActiveProfileEditRequest(
  admin: SupabaseClient,
  profileId: string
): Promise<ProfileEditRequestRecord | null> {
  const { data } = await admin
    .from("profile_edit_requests")
    .select("*")
    .eq("profile_id", profileId)
    .in("status", ACTIVE_EDIT_REQUEST_STATUSES)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as ProfileEditRequestRecord | null) ?? null;
}

export async function getLatestProfileEditRequest(
  admin: SupabaseClient,
  profileId: string
): Promise<ProfileEditRequestRecord | null> {
  const { data } = await admin
    .from("profile_edit_requests")
    .select("*")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as ProfileEditRequestRecord | null) ?? null;
}
