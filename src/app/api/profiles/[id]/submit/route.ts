import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { validateDoctorSubmission } from "@/lib/profiles/doctor";
import { validateIndividualSubmission } from "@/lib/profiles/individual";
import { validateBrandSubmission } from "@/lib/profiles/brand";
import { validateIacSubmission } from "@/lib/profiles/iac";
import { validateWkaSubmission } from "@/lib/profiles/wka";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profiles:submit:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  // Approved profiles are edited directly without needing another submission or admin approval
  try {
    const admin = createAdminClient();
    const { data: liveProfile } = await admin
      .from("profiles")
      .select("id, owner_user_id, editorial_status")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();

    if (liveProfile && liveProfile.editorial_status === "approved") {
      if (liveProfile.owner_user_id !== ctx.userId) {
        return NextResponse.json(
          { error: "Only the profile owner can update this profile." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        {
          error:
            "This profile is already approved. Save Changes directly on the edit page without resubmitting for admin approval.",
        },
        { status: 409 }
      );
    }
  } catch {
    // Fall through to standard submit_profile RPC if service role is unavailable
  }

  const supabase = await createClient();

  // Enforce Doctor-specific required fields + Declaration server-side before RPC submission
  try {
      const { data: profMeta } = await supabase
        .from("profiles")
        .select(
          "display_name, tagline, overview, description, city, state, country, logo_url, slug, owner_user_id, category:categories(slug), field_values:profile_field_values(value_text, value_json, field:category_fields(field_key))"
        )
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();

      if (profMeta && profMeta.owner_user_id === ctx.userId) {
        const catMeta = Array.isArray(profMeta.category)
          ? profMeta.category[0]
          : profMeta.category;
        const catSlug = (catMeta as { slug?: string } | null)?.slug;
        if (
          catSlug === "doctor" ||
          catSlug === "individual" ||
          catSlug === "brand" ||
          catSlug === "iac" ||
          catSlug === "wka"
        ) {
          const fvMap: Record<string, unknown> = {};
          const fvRows = (profMeta.field_values ?? []) as Array<{
            value_text?: string | null;
            value_json?: unknown;
            field?: { field_key?: string } | Array<{ field_key?: string }> | null;
          }>;
          for (const r of fvRows) {
            const fObj = Array.isArray(r.field) ? r.field[0] : r.field;
            const k = fObj?.field_key;
            if (k) fvMap[k] = r.value_json ?? r.value_text ?? "";
          }
          const checkResult =
            catSlug === "doctor"
              ? validateDoctorSubmission({
                  displayName: profMeta.display_name,
                  overview: profMeta.overview,
                  city: profMeta.city,
                  state: profMeta.state,
                  fieldValues: fvMap,
                })
              : catSlug === "individual"
              ? validateIndividualSubmission({
                  displayName: profMeta.display_name,
                  overview: profMeta.overview,
                  city: profMeta.city,
                  state: profMeta.state,
                  fieldValues: fvMap,
                })
              : catSlug === "brand"
              ? validateBrandSubmission({
                  displayName: profMeta.display_name,
                  overview: profMeta.overview,
                  city: profMeta.city,
                  state: profMeta.state,
                  fieldValues: fvMap,
                })
              : catSlug === "iac"
              ? validateIacSubmission({
                  displayName: profMeta.display_name,
                  tagline: profMeta.tagline,
                  overview: profMeta.overview,
                  description: profMeta.description,
                  city: profMeta.city,
                  state: profMeta.state,
                  country: profMeta.country,
                  logoUrl: profMeta.logo_url,
                  slug: profMeta.slug,
                  fieldValues: fvMap,
                })
              : validateWkaSubmission({
                  displayName: profMeta.display_name,
                  tagline: profMeta.tagline,
                  overview: profMeta.overview,
                  description: profMeta.description,
                  city: profMeta.city,
                  state: profMeta.state,
                  country: profMeta.country,
                  logoUrl: profMeta.logo_url,
                  slug: profMeta.slug,
                  fieldValues: fvMap,
                });
        if (!checkResult.ok) {
          return NextResponse.json(
            { error: checkResult.errors[0], issues: checkResult.errors },
            { status: 400 }
          );
        }
      }
    }
  } catch {
    // Let submit_profile RPC handle missing/forbidden errors cleanly if query fails
  }

  const { data: result, error: rpcErr } = await supabase.rpc("submit_profile", {
    p_profile_id: id,
  });

  if (rpcErr) {
    console.error("[POST /api/profiles/[id]/submit] submit_profile RPC failed:", {
      profileId: id,
      code: rpcErr.code,
      message: rpcErr.message,
    });
    const rawMsg = rpcErr.message || "";
    if (rpcErr.code === "P0002") {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    if (rpcErr.code === "42501") {
      return NextResponse.json(
        { error: "You do not have permission to submit this profile." },
        { status: 403 }
      );
    }
    if (rpcErr.code === "22023") {
      if (rawMsg.includes("Please complete")) {
        return NextResponse.json(
          {
            error:
              "Please complete required profile fields (display name, overview, city, state) before submitting.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: "Profile cannot be submitted in its current editorial status." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to submit profile" }, { status: 500 });
  }

  const payload = result as {
    submission: Record<string, unknown>;
    revisionNumber: number;
    isResubmission: boolean;
    fromStatus: string;
    displayName: string;
    biznexId: string;
  };

  await dispatchNotification({
    userId: ctx.userId,
    profileId: id,
    type: payload.isResubmission ? "profile_resubmitted" : "submission_received",
    title: payload.isResubmission ? "Profile Resubmitted" : "Submission Received",
    message: `Your profile "${payload.displayName}" (${payload.biznexId}) has been received for editorial review.`,
    actionUrl: `/dashboard/profiles/${id}/edit`,
    recipientEmail: ctx.email,
  });

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: payload.isResubmission ? "profile.resubmit" : "profile.submit",
    entityType: "profile",
    entityId: id,
    details: { revisionNumber: payload.revisionNumber, fromStatus: payload.fromStatus },
    ipAddress: ip,
  });

  return NextResponse.json({
    ok: true,
    submission: payload.submission,
    revisionNumber: payload.revisionNumber,
  });
}
