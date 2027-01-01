import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import {
  brandRegistrationItemSchema,
  brandRegistrationsSyncSchema,
} from "@/lib/validation/schemas";
import {
  BRAND_MAIN_REGISTRATIONS,
  validateAndNormalizeBrandRegistrations,
  type BrandRegistrationInput,
} from "@/lib/profiles/brand-registrations";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";
import type { BrandRegistrationRecord } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getDbClient() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

const MAIN_ORDER = new Map<string, number>(
  BRAND_MAIN_REGISTRATIONS.map((m, idx) => [m.type, idx])
);

function sortRegistrations(rows: BrandRegistrationRecord[]): BrandRegistrationRecord[] {
  return [...rows].sort((a, b) => {
    if (a.registration_group !== b.registration_group) {
      return a.registration_group === "main" ? -1 : 1;
    }
    if (a.registration_group === "main") {
      return (MAIN_ORDER.get(a.registration_type) ?? 99) - (MAIN_ORDER.get(b.registration_type) ?? 99);
    }
    if ((a.sort_order ?? 0) !== (b.sort_order ?? 0)) {
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    }
    return a.created_at.localeCompare(b.created_at);
  });
}

function hasCoreRegistrationChanged(
  prev: BrandRegistrationRecord,
  next: ReturnType<typeof validateAndNormalizeBrandRegistrations>["items"][number]
): boolean {
  return (
    prev.registration_group !== next.registration_group ||
    prev.registration_type !== next.registration_type ||
    prev.registration_name !== next.registration_name ||
    prev.registration_number !== next.registration_number ||
    (prev.registration_year ?? null) !== (next.registration_year ?? null) ||
    (prev.issuing_authority ?? "") !== (next.issuing_authority ?? "") ||
    (prev.valid_from ?? null) !== (next.valid_from ?? null) ||
    (prev.valid_until ?? null) !== (next.valid_until ?? null) ||
    (prev.supporting_document_path ?? "") !== (next.supporting_document_path ?? "")
  );
}

async function cleanupUnusedDocuments(
  db: Awaited<ReturnType<typeof getDbClient>>,
  candidatePaths: string[],
  retainedPaths: Set<string>
) {
  const toDelete = Array.from(new Set(candidatePaths)).filter(
    (p) => p && !retainedPaths.has(p)
  );
  if (toDelete.length === 0) return;
  try {
    await db.storage.from("verification-documents").remove(toDelete);
  } catch {
    // Non-fatal cleanup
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

  const db = await getDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id, category:categories(slug)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId && !ctx.isEditorialStaff) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const catObj = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  if ((catObj as { slug?: string } | null)?.slug !== "brand") {
    return NextResponse.json(
      { error: "Business registrations are supported only for Brand profiles." },
      { status: 400 }
    );
  }

  const { data, error } = await db
    .from("brand_registrations")
    .select("*")
    .eq("brand_profile_id", id);

  if (error) {
    return NextResponse.json({ error: "Failed to load registrations" }, { status: 500 });
  }

  return NextResponse.json({
    registrations: sortRegistrations((data as BrandRegistrationRecord[]) ?? []),
  });
}

export async function PUT(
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
  const rl = await checkRateLimit(`profiles:registrations:sync:${ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = brandRegistrationsSyncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid registration payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id, editorial_status, category:categories(slug)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const isOwner = profile.owner_user_id === ctx.userId;
  if (!isOwner && !ctx.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const catObj = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  if ((catObj as { slug?: string } | null)?.slug !== "brand") {
    return NextResponse.json(
      { error: "Business registrations are supported only for Brand profiles." },
      { status: 400 }
    );
  }

  if (
    !ctx.isAdmin &&
    !["draft", "changes_requested", "approved"].includes(profile.editorial_status)
  ) {
    return NextResponse.json(
      { error: "Registrations cannot be edited while profile editorial review is active." },
      { status: 409 }
    );
  }

  const check = validateAndNormalizeBrandRegistrations({
    items: parsed.data.registrations as BrandRegistrationInput[],
    ownerUserId: profile.owner_user_id,
    profileId: id,
  });

  if (!check.ok) {
    return NextResponse.json(
      {
        error: check.errors[0] || "Registration validation failed",
        issues: check.errors,
        fieldErrors: check.fieldErrors,
      },
      { status: 400 }
    );
  }

  const { data: existingRowsRaw, error: fetchErr } = await db
    .from("brand_registrations")
    .select("*")
    .eq("brand_profile_id", id);

  if (fetchErr) {
    return NextResponse.json({ error: "Failed to read existing registrations" }, { status: 500 });
  }

  const existingRows = (existingRowsRaw as BrandRegistrationRecord[]) ?? [];
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const existingMainByType = new Map(
    existingRows
      .filter((row) => row.registration_group === "main")
      .map((row) => [row.registration_type, row])
  );

  const matchedExistingIds = new Set<string>();
  const toInsert: Array<Record<string, unknown>> = [];
  const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
  const candidateDocCleanup: string[] = [];

  for (const item of check.items) {
    const existingMatch =
      (item.id ? existingById.get(item.id) : undefined) ??
      (item.registration_group === "main"
        ? existingMainByType.get(item.registration_type)
        : undefined);

    if (existingMatch && !matchedExistingIds.has(existingMatch.id)) {
      matchedExistingIds.add(existingMatch.id);
      const changed = hasCoreRegistrationChanged(existingMatch, item);
      if (
        existingMatch.supporting_document_path &&
        existingMatch.supporting_document_path !== item.supporting_document_path
      ) {
        candidateDocCleanup.push(existingMatch.supporting_document_path);
      }

      toUpdate.push({
        id: existingMatch.id,
        payload: {
          registration_group: item.registration_group,
          registration_type: item.registration_type,
          registration_name: item.registration_name,
          registration_number: item.registration_number,
          registration_year: item.registration_year,
          issuing_authority: item.issuing_authority,
          valid_from: item.valid_from,
          valid_until: item.valid_until,
          supporting_document_bucket: item.supporting_document_bucket,
          supporting_document_path: item.supporting_document_path,
          supporting_document_name: item.supporting_document_name,
          supporting_document_mime: item.supporting_document_mime,
          supporting_document_size_bytes: item.supporting_document_size_bytes,
          additional_information: item.additional_information,
          sort_order: item.sort_order,
          ...(changed
            ? {
                verification_status: "pending",
                verified_by: null,
                verified_at: null,
              }
            : {}),
        },
      });
    } else {
      toInsert.push({
        brand_profile_id: id,
        owner_user_id: profile.owner_user_id,
        registration_group: item.registration_group,
        registration_type: item.registration_type,
        registration_name: item.registration_name,
        registration_number: item.registration_number,
        registration_year: item.registration_year,
        issuing_authority: item.issuing_authority,
        valid_from: item.valid_from,
        valid_until: item.valid_until,
        supporting_document_bucket: item.supporting_document_bucket,
        supporting_document_path: item.supporting_document_path,
        supporting_document_name: item.supporting_document_name,
        supporting_document_mime: item.supporting_document_mime,
        supporting_document_size_bytes: item.supporting_document_size_bytes,
        additional_information: item.additional_information,
        verification_status: "pending",
        verification_notes: "",
        verified_by: null,
        verified_at: null,
        sort_order: item.sort_order,
      });
    }
  }

  const removedIds = existingRows
    .filter((row) => !matchedExistingIds.has(row.id))
    .map((row) => {
      if (row.supporting_document_path) {
        candidateDocCleanup.push(row.supporting_document_path);
      }
      return row.id;
    });

  // Delete removed rows first so updates/inserts never collide with dedup unique indexes
  if (removedIds.length > 0) {
    const { error: delErr } = await db
      .from("brand_registrations")
      .delete()
      .eq("brand_profile_id", id)
      .in("id", removedIds);

    if (delErr) {
      return NextResponse.json({ error: "Failed to remove deleted registrations" }, { status: 500 });
    }
  }

  for (const upd of toUpdate) {
    const { error: updErr } = await db
      .from("brand_registrations")
      .update(upd.payload)
      .eq("id", upd.id)
      .eq("brand_profile_id", id);

    if (updErr) {
      if (updErr.code === "23505") {
        return NextResponse.json(
          { error: "Duplicate registration number detected for the same category." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: "Failed to update registration entry" }, { status: 500 });
    }
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await db.from("brand_registrations").insert(toInsert);
    if (insErr) {
      if (insErr.code === "23505") {
        return NextResponse.json(
          { error: "Duplicate registration entry detected." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: "Failed to save new registrations" }, { status: 500 });
    }
  }

  const retainedPaths = new Set(check.items.map((item) => item.supporting_document_path).filter(Boolean));
  await cleanupUnusedDocuments(db, candidateDocCleanup, retainedPaths);

  const { data: finalRows } = await db
    .from("brand_registrations")
    .select("*")
    .eq("brand_profile_id", id);

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.isAdmin ? "admin" : "contributor",
    action: "brand_registrations.sync",
    entityType: "profile",
    entityId: id,
    details: { count: check.items.length },
    ipAddress: ip,
  });

  return NextResponse.json({
    ok: true,
    registrations: sortRegistrations((finalRows as BrandRegistrationRecord[]) ?? []),
  });
}

export async function POST(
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
  const rl = await checkRateLimit(`profiles:registrations:add:${ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = brandRegistrationItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid registration entry", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id, editorial_status, category:categories(slug)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId && !ctx.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const catObj = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  if ((catObj as { slug?: string } | null)?.slug !== "brand") {
    return NextResponse.json(
      { error: "Business registrations are supported only for Brand profiles." },
      { status: 400 }
    );
  }

  if (
    !ctx.isAdmin &&
    !["draft", "changes_requested", "approved"].includes(profile.editorial_status)
  ) {
    return NextResponse.json(
      { error: "Registrations cannot be edited while profile editorial review is active." },
      { status: 409 }
    );
  }

  const check = validateAndNormalizeBrandRegistrations({
    items: [parsed.data as BrandRegistrationInput],
    ownerUserId: profile.owner_user_id,
    profileId: id,
  });

  if (!check.ok || check.items.length === 0) {
    return NextResponse.json(
      { error: check.errors[0] || "Registration validation failed" },
      { status: 400 }
    );
  }

  const item = check.items[0];
  const { data: created, error: insErr } = await db
    .from("brand_registrations")
    .insert({
      brand_profile_id: id,
      owner_user_id: profile.owner_user_id,
      registration_group: item.registration_group,
      registration_type: item.registration_type,
      registration_name: item.registration_name,
      registration_number: item.registration_number,
      registration_year: item.registration_year,
      issuing_authority: item.issuing_authority,
      valid_from: item.valid_from,
      valid_until: item.valid_until,
      supporting_document_bucket: item.supporting_document_bucket,
      supporting_document_path: item.supporting_document_path,
      supporting_document_name: item.supporting_document_name,
      supporting_document_mime: item.supporting_document_mime,
      supporting_document_size_bytes: item.supporting_document_size_bytes,
      additional_information: item.additional_information,
      verification_status: "pending",
      verification_notes: "",
      verified_by: null,
      verified_at: null,
      sort_order: item.sort_order,
    })
    .select("*")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      return NextResponse.json(
        { error: "This registration entry already exists on the Brand profile." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to save registration" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, registration: created }, { status: 201 });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const regId = String(searchParams.get("regId") ?? "").trim();

  if (!UUID_RE.test(id) || !UUID_RE.test(regId)) {
    return NextResponse.json({ error: "Valid profileId and regId are required" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id, editorial_status")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId && !ctx.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (
    !ctx.isAdmin &&
    !["draft", "changes_requested", "approved"].includes(profile.editorial_status)
  ) {
    return NextResponse.json(
      { error: "Registrations cannot be deleted while profile editorial review is active." },
      { status: 409 }
    );
  }

  const { data: existing } = await db
    .from("brand_registrations")
    .select("id, supporting_document_path")
    .eq("id", regId)
    .eq("brand_profile_id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Registration record not found" }, { status: 404 });
  }

  const { error: delErr } = await db
    .from("brand_registrations")
    .delete()
    .eq("id", regId)
    .eq("brand_profile_id", id);

  if (delErr) {
    return NextResponse.json({ error: "Failed to delete registration" }, { status: 500 });
  }

  if (existing.supporting_document_path) {
    await cleanupUnusedDocuments(db, [existing.supporting_document_path], new Set());
  }

  return NextResponse.json({ ok: true });
}
