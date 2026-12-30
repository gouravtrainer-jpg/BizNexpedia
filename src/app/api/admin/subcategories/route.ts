import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { slugifySubcategoryLabel } from "@/lib/profiles/iac-wka-shared";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const adminSubcategoryActionSchema = z.object({
  action: z.enum([
    "create",
    "update",
    "toggle_active",
    "approve_request",
    "reject_request",
    "assign_profile_category",
  ]),
  id: z.string().uuid().optional(),
  categorySlug: z.enum(["iac", "wka"]).optional(),
  label: z.string().trim().min(2).max(140).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(1).max(9999).optional(),
  profileId: z.string().uuid().optional(),
});

async function getDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = await getDb();
  const { data: cats } = await db
    .from("categories")
    .select("id, slug, name, id_prefix")
    .in("slug", ["iac", "wka"]);

  const catIds = (cats ?? []).map((c) => c.id);
  if (catIds.length === 0) {
    return NextResponse.json({ categories: [], items: [] });
  }

  const { data: items, error } = await db
    .from("profile_subcategories")
    .select("*")
    .in("category_id", catIds)
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "Failed to load subcategories" }, { status: 500 });
  }

  return NextResponse.json({ categories: cats ?? [], items: items ?? [] });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:subcategories:${auth.ctx.userId}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = adminSubcategoryActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subcategory action payload" },
      { status: 400 }
    );
  }

  const { action, id, categorySlug, label, isActive, sortOrder, profileId } = parsed.data;
  const db = await getDb();
  const nowIso = new Date().toISOString();

  if (action === "create") {
    if (!categorySlug || !label) {
      return NextResponse.json({ error: "Category and label are required" }, { status: 400 });
    }
    const { data: cat } = await db
      .from("categories")
      .select("id")
      .eq("slug", categorySlug)
      .maybeSingle();
    if (!cat?.id) {
      return NextResponse.json({ error: "Target category not found" }, { status: 404 });
    }
    const slug = slugifySubcategoryLabel(label);
    const { data: created, error } = await db
      .from("profile_subcategories")
      .upsert(
        {
          category_id: cat.id,
          label: label.trim(),
          slug,
          status: "approved",
          is_active: true,
          sort_order: sortOrder ?? 50,
          reviewed_by: auth.ctx.userId,
          reviewed_at: nowIso,
        },
        { onConflict: "category_id,slug" }
      )
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json({ error: "Failed to save category option" }, { status: 500 });
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.subcategory.create",
      entityType: "profile_subcategory",
      entityId: created.id,
      details: { categorySlug, label },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, item: created }, { status: 201 });
  }

  if (action === "assign_profile_category") {
    if (!profileId || !label) {
      return NextResponse.json({ error: "profileId and label are required" }, { status: 400 });
    }
    const { data: profile } = await db
      .from("profiles")
      .select("id, category_id, category:categories(slug)")
      .eq("id", profileId)
      .maybeSingle();
    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    const catObj = Array.isArray(profile.category) ? profile.category[0] : profile.category;
    const catSlug = (catObj as { slug?: string } | null)?.slug;
    const primaryKey = catSlug === "wka" ? "talent_category" : "professional_category";

    const { data: catFields } = await db
      .from("category_fields")
      .select("id, field_key")
      .eq("category_id", profile.category_id)
      .in("field_key", [primaryKey, "approved_custom_category"]);

    const fieldMap = new Map((catFields ?? []).map((f) => [f.field_key, f.id]));
    const updates: Array<Record<string, unknown>> = [];
    if (fieldMap.has(primaryKey)) {
      updates.push({
        profile_id: profileId,
        field_id: fieldMap.get(primaryKey)!,
        value_text: label.trim(),
        value_json: null,
      });
    }
    if (fieldMap.has("approved_custom_category")) {
      updates.push({
        profile_id: profileId,
        field_id: fieldMap.get("approved_custom_category")!,
        value_text: label.trim(),
        value_json: null,
      });
    }
    if (updates.length > 0) {
      await db.from("profile_field_values").upsert(updates, { onConflict: "profile_id,field_id" });
    }
    await db
      .from("profiles")
      .update({ primary_industry_or_role: label.trim() })
      .eq("id", profileId);

    return NextResponse.json({ ok: true });
  }

  if (!id) {
    return NextResponse.json({ error: "Subcategory ID is required" }, { status: 400 });
  }

  const { data: existing } = await db
    .from("profile_subcategories")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: "Subcategory not found" }, { status: 404 });
  }

  if (action === "update") {
    const patch: Record<string, unknown> = {};
    if (label) {
      patch.label = label.trim();
      patch.slug = slugifySubcategoryLabel(label);
    }
    if (typeof sortOrder === "number") patch.sort_order = sortOrder;
    const { data: updated, error } = await db
      .from("profile_subcategories")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error || !updated) {
      return NextResponse.json({ error: "Failed to update category option" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item: updated });
  }

  if (action === "toggle_active") {
    const nextActive = typeof isActive === "boolean" ? isActive : !existing.is_active;
    const { data: updated, error } = await db
      .from("profile_subcategories")
      .update({ is_active: nextActive })
      .eq("id", id)
      .select("*")
      .single();
    if (error || !updated) {
      return NextResponse.json({ error: "Failed to toggle category status" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item: updated });
  }

  if (action === "approve_request" || action === "reject_request") {
    const approved = action === "approve_request";
    const finalLabel = label?.trim() || existing.label;
    const { data: updated, error } = await db
      .from("profile_subcategories")
      .update({
        label: finalLabel,
        slug: slugifySubcategoryLabel(finalLabel),
        status: approved ? "approved" : "rejected",
        is_active: approved,
        reviewed_by: auth.ctx.userId,
        reviewed_at: nowIso,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: "Failed to process category request" }, { status: 500 });
    }

    if (approved && existing.requested_profile_id) {
      const { data: prof } = await db
        .from("profiles")
        .select("id, category_id, category:categories(slug)")
        .eq("id", existing.requested_profile_id)
        .maybeSingle();

      if (prof) {
        const { data: cf } = await db
          .from("category_fields")
          .select("id, field_key")
          .eq("category_id", prof.category_id)
          .eq("field_key", "approved_custom_category")
          .maybeSingle();
        if (cf?.id) {
          await db.from("profile_field_values").upsert(
            {
              profile_id: prof.id,
              field_id: cf.id,
              value_text: finalLabel,
              value_json: null,
            },
            { onConflict: "profile_id,field_id" }
          );
        }
        await db
          .from("profiles")
          .update({ primary_industry_or_role: finalLabel })
          .eq("id", prof.id);
      }
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: approved ? "admin.subcategory.approved" : "admin.subcategory.rejected",
      entityType: "profile_subcategory",
      entityId: id,
      details: { label: finalLabel, requestedProfileId: existing.requested_profile_id },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, item: updated });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
