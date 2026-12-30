import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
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
import { slugifyProfileName } from "@/lib/workflows/status-machine";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";
import crypto from "crypto";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*, category:categories(*)")
    .eq("owner_user_id", ctx.userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Failed to fetch profiles" }, { status: 500 });
  }

  return NextResponse.json({ profiles: data ?? [] });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profiles:create:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const input = parsed.data;
  const supabase = await createClient();

  try {
    // Check category & payment requirement using authenticated RLS session
    const { data: category, error: catErr } = await supabase
      .from("categories")
      .select("*")
      .eq("id", input.categoryId)
      .eq("is_active", true)
      .maybeSingle();

    if (catErr) {
      console.error("[POST /api/profiles] Category lookup failed:", catErr);
      return NextResponse.json({ error: "Failed to verify selected category" }, { status: 500 });
    }

    if (!category) {
      return NextResponse.json({ error: "Invalid or inactive category" }, { status: 400 });
    }

    const suffix = crypto.randomBytes(3).toString("hex");
    const customSlug = input.slug ? normalizeSlugSegment(input.slug) : "";
    const slug = customSlug || slugifyProfileName(input.displayName, suffix);

    const initialPaymentStatus = category.is_paid_required ? "pending" : "not_required";
    const initialSubscriptionStatus = "not_applicable";

    let effectiveFieldValues = input.fieldValues ?? {};
    let effectivePrimaryRole = input.primaryIndustryOrRole;
    let pendingCustomCategory: string | undefined;

    if (category.slug === "doctor") {
      const normalizedDoctor = normalizeDoctorFieldValues(effectiveFieldValues);
      if (normalizedDoctor.error) {
        return NextResponse.json(
          { error: normalizedDoctor.error },
          { status: 400 }
        );
      }
      effectiveFieldValues = normalizedDoctor.fieldValues;
      if (!effectivePrimaryRole.trim() && typeof effectiveFieldValues.specialization === "string") {
        effectivePrimaryRole = effectiveFieldValues.specialization;
      }
    } else if (category.slug === "individual") {
      const normalizedInd = normalizeIndividualFieldValues(effectiveFieldValues);
      if (normalizedInd.error) {
        return NextResponse.json(
          { error: normalizedInd.error },
          { status: 400 }
        );
      }
      effectiveFieldValues = normalizedInd.fieldValues;
      if (!effectivePrimaryRole.trim()) {
        effectivePrimaryRole =
          (typeof effectiveFieldValues.current_role_title === "string" &&
            effectiveFieldValues.current_role_title) ||
          (typeof effectiveFieldValues.professional_category === "string" &&
            effectiveFieldValues.professional_category) ||
          "";
      }
    } else if (category.slug === "brand") {
      const normalizedBrand = normalizeBrandFieldValues(effectiveFieldValues);
      if (normalizedBrand.error) {
        return NextResponse.json(
          { error: normalizedBrand.error },
          { status: 400 }
        );
      }
      effectiveFieldValues = normalizedBrand.fieldValues;
      if (!effectivePrimaryRole.trim()) {
        effectivePrimaryRole =
          (typeof effectiveFieldValues.industry_segment === "string" &&
            effectiveFieldValues.industry_segment) ||
          (typeof effectiveFieldValues.brand_category === "string" &&
            effectiveFieldValues.brand_category) ||
          "";
      }
    } else if (category.slug === "iac") {
      const approvedLabels = await fetchApprovedSubcategoryLabels(supabase, category.id);
      const normalizedIac = normalizeIacFieldValues(effectiveFieldValues, {
        approvedCategoryLabels: approvedLabels,
      });
      if (normalizedIac.error) {
        return NextResponse.json({ error: normalizedIac.error }, { status: 400 });
      }
      effectiveFieldValues = normalizedIac.fieldValues;
      pendingCustomCategory = normalizedIac.pendingCustomCategory;
      if (!effectivePrimaryRole.trim()) {
        const chosenCat = String(effectiveFieldValues.professional_category ?? "");
        effectivePrimaryRole =
          chosenCat === "Other"
            ? String(effectiveFieldValues.approved_custom_category || "Influencer, Artist & Celebrity")
            : chosenCat || String(effectiveFieldValues.area_of_expertise || "");
      }
    } else if (category.slug === "wka") {
      const approvedLabels = await fetchApprovedSubcategoryLabels(supabase, category.id);
      const normalizedWka = normalizeWkaFieldValues(effectiveFieldValues, {
        approvedCategoryLabels: approvedLabels,
      });
      if (normalizedWka.error) {
        return NextResponse.json({ error: normalizedWka.error }, { status: 400 });
      }
      effectiveFieldValues = normalizedWka.fieldValues;
      pendingCustomCategory = normalizedWka.pendingCustomCategory;
      if (!effectivePrimaryRole.trim()) {
        const chosenCat = String(effectiveFieldValues.talent_category ?? "");
        effectivePrimaryRole =
          chosenCat === "Other"
            ? String(effectiveFieldValues.approved_custom_category || "Wonder Kid & Young Achiever")
            : chosenCat || String(effectiveFieldValues.area_of_excellence || "");
      }
    }

    const { data: created, error: insertErr } = await supabase
      .from("profiles")
      .insert({
        biznex_id: "", // assigned by PostgreSQL trigger trg_profiles_assign_biznex_id
        slug,
        owner_user_id: ctx.userId,
        category_id: input.categoryId,
        display_name: input.displayName,
        tagline: input.tagline,
        overview: input.overview,
        description: input.description,
        primary_industry_or_role: effectivePrimaryRole,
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
        editorial_status: "draft",
        publication_status: "unpublished",
        payment_status: initialPaymentStatus,
        verification_status: "not_requested",
        subscription_status: initialSubscriptionStatus,
        seo_title: input.seoTitle || input.displayName,
        seo_description: input.seoDescription || input.tagline || input.overview.slice(0, 155),
      })
      .select("*")
      .single();

    if (insertErr || !created) {
      console.error("[POST /api/profiles] Profile insert failed:", insertErr);
      if (insertErr?.code === "23505") {
        return NextResponse.json(
          { error: "A profile with these details already exists." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Failed to create draft profile" },
        { status: 500 }
      );
    }

    // Upsert dynamic category field values
    const fieldEntries = Object.entries(effectiveFieldValues);
    if (fieldEntries.length > 0) {
      const { data: catFields, error: cfErr } = await supabase
        .from("category_fields")
        .select("id, field_key")
        .eq("category_id", input.categoryId);

      if (cfErr) {
        console.error("[POST /api/profiles] category_fields lookup failed:", cfErr);
        return NextResponse.json(
          { error: "Draft created, but failed to load category fields." },
          { status: 500 }
        );
      }

      const fieldMap = new Map((catFields ?? []).map((f) => [f.field_key, f.id]));
      const rows = fieldEntries
        .filter(([key]) => fieldMap.has(key))
        .map(([key, val]) => ({
          profile_id: created.id,
          field_id: fieldMap.get(key)!,
          value_text:
            typeof val === "string" || typeof val === "number" || typeof val === "boolean"
              ? String(val)
              : null,
          value_json: Array.isArray(val) || (typeof val === "object" && val !== null) ? val : null,
        }));

      if (rows.length > 0) {
        const { error: fvErr } = await supabase
          .from("profile_field_values")
          .upsert(rows, { onConflict: "profile_id,field_id" });
        if (fvErr) {
          console.error("[POST /api/profiles] profile_field_values upsert failed:", fvErr);
          return NextResponse.json(
            { error: "Draft created, but failed to save category attributes." },
            { status: 500 }
          );
        }
      }
    }

    // Insert profile sections
    if (input.sections.length > 0) {
      const { error: secErr } = await supabase.from("profile_sections").insert(
        input.sections.map((s, idx) => ({
          profile_id: created.id,
          section_type: s.section_type,
          title: s.title,
          content: s.content,
          metadata_json: s.metadata_json ?? {},
          sort_order: s.sort_order ?? idx,
          is_visible: s.is_visible,
        }))
      );
      if (secErr) {
        console.error("[POST /api/profiles] profile_sections insert failed:", secErr);
        return NextResponse.json(
          { error: "Draft created, but failed to save additional sections." },
          { status: 500 }
        );
      }
    }

    if (pendingCustomCategory) {
      await recordPendingCustomSubcategory({
        client: supabase,
        categoryId: category.id,
        label: pendingCustomCategory,
        userId: ctx.userId,
        profileId: created.id,
      });
    }

    // Optional server-only submission_events & audit log (requires SUPABASE_SERVICE_ROLE_KEY)
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const admin = createAdminClient();
        await admin.from("submission_events").insert({
          profile_id: created.id,
          actor_id: ctx.userId,
          actor_role: "contributor",
          event_type: "draft_created",
          to_status: "draft",
          note: "Initial draft created",
        });
      } catch (eventErr) {
        console.error("[POST /api/profiles] Non-fatal submission_events insert failed:", eventErr);
      }
    }

    await logAuditEvent({
      actorId: ctx.userId,
      actorRole: "contributor",
      action: "profile.create_draft",
      entityType: "profile",
      entityId: created.id,
      details: { biznex_id: created.biznex_id, category: category.slug },
      ipAddress: ip,
    });

    return NextResponse.json({ profile: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/profiles] Unhandled error:", err);
    return NextResponse.json(
      { error: "Internal server error while creating draft" },
      { status: 500 }
    );
  }
}
