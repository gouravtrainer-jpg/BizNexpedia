import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { profileUpsertSchema } from "@/lib/validation/schemas";
import { normalizeDoctorFieldValues } from "@/lib/profiles/doctor";
import { normalizeIndividualFieldValues } from "@/lib/profiles/individual";
import { normalizeBrandFieldValues } from "@/lib/profiles/brand";
import { normalizeIacFieldValues } from "@/lib/profiles/iac";
import { normalizeWkaFieldValues } from "@/lib/profiles/wka";
import { normalizeSlugSegment } from "@/lib/profiles/iac-wka-shared";
import {
  fetchApprovedSubcategoryLabels,
  recordPendingCustomSubcategory,
} from "@/lib/profiles/subcategories";
import {
  buildLiveProfileSnapshot,
  getActiveProfileEditRequest,
  mergeUpsertInputIntoSnapshot,
  UNLOCKED_EDIT_REQUEST_STATUSES,
} from "@/lib/profiles/edit-requests";
import { isSupabaseConfigured } from "@/lib/utils";
import type { ProfileEditRequestRecord, ProfileStagedSnapshot } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getProfilesDbClient() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await getProfilesDbClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("*, category:categories(*)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId && !ctx.isEditorialStaff) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [fieldValuesRes, sectionsRes, mediaRes, notesRes, eventsRes, revisionsRes, editRequestsRes] =
    await Promise.all([
      admin.from("profile_field_values").select("*, field:category_fields(*)").eq("profile_id", id),
      admin.from("profile_sections").select("*").eq("profile_id", id).order("sort_order"),
      admin.from("profile_media").select("*").eq("profile_id", id).order("sort_order"),
      admin.from("correction_notes").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
      admin.from("submission_events").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
      admin.from("profile_revisions").select("id, revision_number, reason, created_at").eq("profile_id", id).order("revision_number", { ascending: false }),
      admin.from("profile_edit_requests").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    ]);

  return NextResponse.json({
    profile,
    fieldValues: fieldValuesRes.data ?? [],
    sections: sectionsRes.data ?? [],
    media: mediaRes.data ?? [],
    correctionNotes: notesRes.data ?? [],
    events: eventsRes.data ?? [],
    revisions: revisionsRes.data ?? [],
    editRequests: editRequestsRes.data ?? [],
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profiles:update:${ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const admin = await getProfilesDbClient();
  const { data: existing } = await admin
    .from("profiles")
    .select("*, category:categories(slug)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const isOwner = existing.owner_user_id === ctx.userId;
  if (!isOwner && !ctx.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let authorizedEditRequest: ProfileEditRequestRecord | null = null;
  if (!ctx.isAdmin && existing.editorial_status === "approved") {
    authorizedEditRequest = await getActiveProfileEditRequest(admin, id);
    if (
      !authorizedEditRequest ||
      !UNLOCKED_EDIT_REQUEST_STATUSES.includes(authorizedEditRequest.status)
    ) {
      return NextResponse.json(
        {
          error:
            "This approved profile is locked. Submit a Profile Edit Request and wait for Administrator authorization before editing.",
        },
        { status: 409 }
      );
    }
  } else if (!ctx.isAdmin && !["draft", "changes_requested"].includes(existing.editorial_status)) {
    return NextResponse.json(
      {
        error: `Profile cannot be edited while editorial status is '${existing.editorial_status}'.`,
      },
      { status: 409 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = profileUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let input = parsed.data;
  const existingCat = Array.isArray(existing.category)
    ? existing.category[0]
    : existing.category;
  const existingCatSlug = (existingCat as { slug?: string } | null)?.slug;

  if (existingCatSlug === "doctor") {
    const normalizedDoctor = normalizeDoctorFieldValues(input.fieldValues ?? {});
    if (normalizedDoctor.error) {
      return NextResponse.json(
        { error: normalizedDoctor.error },
        { status: 400 }
      );
    }
    const spec =
      typeof normalizedDoctor.fieldValues.specialization === "string"
        ? normalizedDoctor.fieldValues.specialization
        : "";
    input = {
      ...input,
      primaryIndustryOrRole: input.primaryIndustryOrRole.trim() || spec,
      fieldValues: normalizedDoctor.fieldValues,
    };
  } else if (existingCatSlug === "individual") {
    const normalizedInd = normalizeIndividualFieldValues(input.fieldValues ?? {});
    if (normalizedInd.error) {
      return NextResponse.json(
        { error: normalizedInd.error },
        { status: 400 }
      );
    }
    const roleOrCat =
      (typeof normalizedInd.fieldValues.current_role_title === "string" &&
        normalizedInd.fieldValues.current_role_title) ||
      (typeof normalizedInd.fieldValues.professional_category === "string" &&
        normalizedInd.fieldValues.professional_category) ||
      "";
    input = {
      ...input,
      primaryIndustryOrRole: input.primaryIndustryOrRole.trim() || roleOrCat,
      fieldValues: normalizedInd.fieldValues,
    };
  } else if (existingCatSlug === "brand") {
    const normalizedBrand = normalizeBrandFieldValues(input.fieldValues ?? {});
    if (normalizedBrand.error) {
      return NextResponse.json(
        { error: normalizedBrand.error },
        { status: 400 }
      );
    }
    const brandRole =
      (typeof normalizedBrand.fieldValues.industry_segment === "string" &&
        normalizedBrand.fieldValues.industry_segment) ||
      (typeof normalizedBrand.fieldValues.brand_category === "string" &&
        normalizedBrand.fieldValues.brand_category) ||
      "";
    input = {
      ...input,
      primaryIndustryOrRole: input.primaryIndustryOrRole.trim() || brandRole,
      fieldValues: normalizedBrand.fieldValues,
    };
  } else if (existingCatSlug === "iac") {
    const approvedLabels = await fetchApprovedSubcategoryLabels(admin, existing.category_id);
    const normalizedIac = normalizeIacFieldValues(input.fieldValues ?? {}, {
      approvedCategoryLabels: approvedLabels,
    });
    if (normalizedIac.error) {
      return NextResponse.json({ error: normalizedIac.error }, { status: 400 });
    }
    const chosenCat = String(normalizedIac.fieldValues.professional_category ?? "");
    const iacRole =
      chosenCat === "Other"
        ? String(
            normalizedIac.fieldValues.approved_custom_category || "Influencer, Artist & Celebrity"
          )
        : chosenCat || String(normalizedIac.fieldValues.area_of_expertise || "");
    input = {
      ...input,
      primaryIndustryOrRole: input.primaryIndustryOrRole.trim() || iacRole,
      fieldValues: normalizedIac.fieldValues,
    };
    if (normalizedIac.pendingCustomCategory) {
      await recordPendingCustomSubcategory({
        client: admin,
        categoryId: existing.category_id,
        label: normalizedIac.pendingCustomCategory,
        userId: ctx.userId,
        profileId: id,
      });
    }
  } else if (existingCatSlug === "wka") {
    const approvedLabels = await fetchApprovedSubcategoryLabels(admin, existing.category_id);
    const normalizedWka = normalizeWkaFieldValues(input.fieldValues ?? {}, {
      approvedCategoryLabels: approvedLabels,
    });
    if (normalizedWka.error) {
      return NextResponse.json({ error: normalizedWka.error }, { status: 400 });
    }
    const chosenCat = String(normalizedWka.fieldValues.talent_category ?? "");
    const wkaRole =
      chosenCat === "Other"
        ? String(
            normalizedWka.fieldValues.approved_custom_category || "Wonder Kid & Young Achiever"
          )
        : chosenCat || String(normalizedWka.fieldValues.area_of_excellence || "");
    input = {
      ...input,
      primaryIndustryOrRole: input.primaryIndustryOrRole.trim() || wkaRole,
      fieldValues: normalizedWka.fieldValues,
    };
    if (normalizedWka.pendingCustomCategory) {
      await recordPendingCustomSubcategory({
        client: admin,
        categoryId: existing.category_id,
        label: normalizedWka.pendingCustomCategory,
        userId: ctx.userId,
        profileId: id,
      });
    }
  }

  // When editing an approved profile after Admin authorization, stage updates safely without mutating the live public profile!
  if (authorizedEditRequest) {
    const rawStagedMedia = (body as { stagedMedia?: unknown }).stagedMedia;
    const baseSnapshot =
      authorizedEditRequest.staged_snapshot_json ??
      (await buildLiveProfileSnapshot(admin, id));

    if (!baseSnapshot) {
      return NextResponse.json({ error: "Failed to initialize staged draft." }, { status: 500 });
    }

    const sanitizedStagedMedia: ProfileStagedSnapshot["media"] | undefined = Array.isArray(
      rawStagedMedia
    )
      ? rawStagedMedia
          .filter(
            (m): m is ProfileStagedSnapshot["media"][number] =>
              typeof m === "object" &&
              m !== null &&
              typeof (m as { public_url?: unknown }).public_url === "string"
          )
          .slice(0, 25)
      : undefined;

    const nextSnapshot = mergeUpsertInputIntoSnapshot(baseSnapshot, {
      ...input,
      stagedMedia: sanitizedStagedMedia,
    });

    const { data: savedReq, error: stageErr } = await admin
      .from("profile_edit_requests")
      .update({ staged_snapshot_json: nextSnapshot })
      .eq("id", authorizedEditRequest.id)
      .eq("contributor_id", ctx.userId)
      .in("status", UNLOCKED_EDIT_REQUEST_STATUSES)
      .select("id")
      .maybeSingle();

    if (stageErr || !savedReq) {
      return NextResponse.json(
        { error: "Profile edit authorization changed or could not be saved." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      profile: {
        ...existing,
        ...nextSnapshot.profile,
      },
      staged: true,
      editRequestId: authorizedEditRequest.id,
    });
  }

  const requestedSlug = input.slug ? normalizeSlugSegment(input.slug) : "";

  let updateQuery = admin
    .from("profiles")
    .update({
      ...(requestedSlug ? { slug: requestedSlug } : {}),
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
      social_links: input.socialLinks,
      logo_url: input.logoUrl ?? "",
      cover_url: input.coverUrl ?? "",
      seo_title: input.seoTitle || input.displayName,
      seo_description: input.seoDescription || input.tagline || input.overview.slice(0, 155),
    })
    .eq("id", id)
    .is("deleted_at", null);

  if (!ctx.isAdmin) {
    updateQuery = updateQuery
      .eq("owner_user_id", ctx.userId)
      .in("editorial_status", ["draft", "changes_requested"]);
  }

  const { data: updated, error: updateErr } = await updateQuery.select("*").maybeSingle();

  if (updateErr) {
    if (updateErr.code === "23505") {
      return NextResponse.json(
        { error: "This Profile URL Slug is already in use. Please choose another slug." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Profile state changed and can no longer be edited in its current editorial status." },
      { status: 409 }
    );
  }

  // Update dynamic field values
  const fieldEntries = Object.entries(input.fieldValues ?? {});
  if (fieldEntries.length > 0) {
    const { data: catFields } = await admin
      .from("category_fields")
      .select("id, field_key")
      .eq("category_id", existing.category_id);

    const fieldMap = new Map((catFields ?? []).map((f) => [f.field_key, f.id]));
    const rows = fieldEntries
      .filter(([key]) => fieldMap.has(key))
      .map(([key, val]) => ({
        profile_id: id,
        field_id: fieldMap.get(key)!,
        value_text: typeof val === "string" || typeof val === "number" || typeof val === "boolean" ? String(val) : null,
        value_json: Array.isArray(val) || (typeof val === "object" && val !== null) ? val : null,
      }));

    if (rows.length > 0) {
      await admin.from("profile_field_values").upsert(rows, { onConflict: "profile_id,field_id" });
    }
  }

  // Replace sections
  await admin.from("profile_sections").delete().eq("profile_id", id);
  if (input.sections.length > 0) {
    await admin.from("profile_sections").insert(
      input.sections.map((s, idx) => ({
        profile_id: id,
        section_type: s.section_type,
        title: s.title,
        content: s.content,
        metadata_json: s.metadata_json ?? {},
        sort_order: s.sort_order ?? idx,
        is_visible: s.is_visible,
      }))
    );
  }

  return NextResponse.json({ profile: updated });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profiles:delete:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const db = await getProfilesDbClient();
  const { data: existing } = await db
    .from("profiles")
    .select("id, biznex_id, display_name, owner_user_id, editorial_status, publication_status, deleted_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const isOwner = existing.owner_user_id === ctx.userId;
  if (!isOwner && !ctx.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Respect administrative suspension locks: contributors cannot bypass moderation holds.
  if (!ctx.isAdmin && existing.publication_status === "suspended") {
    return NextResponse.json(
      {
        error:
          "Suspended profiles cannot be deleted by contributors. Please contact administration.",
      },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();

  // Soft-archive the profile so payments, invoices, subscriptions, revisions, and audit logs remain intact,
  // while immediately removing dashboard & public visibility.
  let deleteQuery = db
    .from("profiles")
    .update({
      deleted_at: nowIso,
      publication_status: "archived",
      is_featured: false,
      featured_rank: null,
      logo_url: "",
      cover_url: "",
    })
    .eq("id", id)
    .is("deleted_at", null);

  if (!ctx.isAdmin) {
    deleteQuery = deleteQuery.eq("owner_user_id", ctx.userId);
  }

  const { data: deletedProfile, error: deleteErr } = await deleteQuery
    .select("id, biznex_id, display_name, publication_status, deleted_at")
    .maybeSingle();

  if (deleteErr || !deletedProfile) {
    return NextResponse.json(
      { error: "Unable to delete profile right now." },
      { status: 500 }
    );
  }

  // Clean up non-compliance profile-media files belonging strictly to this profile (preserving verification docs & invoices)
  try {
    const { data: mediaRows } = await db
      .from("profile_media")
      .select("id, storage_bucket, storage_path")
      .eq("profile_id", id);

    const mediaList = (mediaRows ?? []) as Array<{
      id: string;
      storage_bucket?: string;
      storage_path?: string;
    }>;

    const pathsByBucket = new Map<string, string[]>();
    for (const row of mediaList) {
      if (
        row.storage_bucket === "profile-media" &&
        row.storage_path &&
        row.storage_path.startsWith(`${existing.owner_user_id}/${id}/`)
      ) {
        const list = pathsByBucket.get(row.storage_bucket) ?? [];
        list.push(row.storage_path);
        pathsByBucket.set(row.storage_bucket, list);
      }
    }

    for (const [bucket, paths] of pathsByBucket.entries()) {
      if (paths.length > 0 && typeof db.storage?.from === "function") {
        await db.storage.from(bucket).remove(paths).catch(() => null);
      }
    }

    await db.from("profile_media").delete().eq("profile_id", id);
  } catch {
    // Non-fatal: profile is already safely archived and excluded from public/dashboard queries
  }

  // Close any open edit requests cleanly without altering financial or audit tables
  try {
    await db
      .from("profile_edit_requests")
      .update({
        status: "rejected",
        rejection_reason: "Profile deleted by account owner",
      })
      .eq("profile_id", id)
      .in("status", ["pending", "approved", "submitted", "under_review", "changes_requested"]);
  } catch {
    // Non-fatal
  }

  try {
    await db.from("submission_events").insert({
      profile_id: id,
      actor_id: ctx.userId,
      actor_role: ctx.isAdmin ? "admin" : "contributor",
      event_type: "archived",
      from_status: existing.publication_status,
      to_status: "archived",
      note: "Profile deleted by owner",
    });
  } catch {
    // Non-fatal
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.isAdmin ? (authRoleFromContext(ctx.roles) ?? "admin") : "contributor",
    action: ctx.isAdmin ? "admin.profile.deleted" : "contributor.profile.deleted",
    entityType: "profile",
    entityId: id,
    details: {
      biznexId: existing.biznex_id,
      displayName: existing.display_name,
      previousEditorialStatus: existing.editorial_status,
      previousPublicationStatus: existing.publication_status,
    },
    ipAddress: ip,
  });

  return NextResponse.json({
    ok: true,
    deletedId: deletedProfile.id,
  });
}

function authRoleFromContext(roles: string[]): string | undefined {
  return roles[0];
}
