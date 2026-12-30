import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import {
  buildLiveProfileSnapshot,
  getActiveProfileEditRequest,
  UNLOCKED_EDIT_REQUEST_STATUSES,
} from "@/lib/profiles/edit-requests";
import { validateDoctorSubmission } from "@/lib/profiles/doctor";
import { validateIndividualSubmission } from "@/lib/profiles/individual";
import { validateBrandSubmission } from "@/lib/profiles/brand";
import { validateIacSubmission } from "@/lib/profiles/iac";
import { validateWkaSubmission } from "@/lib/profiles/wka";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { isSupabaseConfigured } from "@/lib/utils";
import type { ProfileStagedSnapshot } from "@/types/database";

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

  // Handle Admin-authorized post-approval staged profile update submission without altering live public status
  try {
    const admin = createAdminClient();
    const { data: liveProfile } = await admin
      .from("profiles")
      .select("id, owner_user_id, display_name, biznex_id, editorial_status, category:categories(slug)")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();

    const liveCat = liveProfile
      ? Array.isArray(liveProfile.category)
        ? liveProfile.category[0]
        : liveProfile.category
      : null;
    const liveCatSlug = (liveCat as { slug?: string } | null)?.slug;

    if (liveProfile && liveProfile.editorial_status === "approved") {
      if (liveProfile.owner_user_id !== ctx.userId) {
        return NextResponse.json(
          { error: "Only the profile owner can submit updated profile changes." },
          { status: 403 }
        );
      }

      const activeReq = await getActiveProfileEditRequest(admin, id);
      if (!activeReq || !UNLOCKED_EDIT_REQUEST_STATUSES.includes(activeReq.status)) {
        return NextResponse.json(
          { error: "Profile edit authorization is required before submitting updates." },
          { status: 409 }
        );
      }

      const stagedSnapshot: ProfileStagedSnapshot | null =
        activeReq.staged_snapshot_json ?? (await buildLiveProfileSnapshot(admin, id));

      const sp = stagedSnapshot?.profile;
      if (
        !stagedSnapshot ||
        !sp ||
        !sp.display_name?.trim() ||
        !sp.overview?.trim() ||
        !sp.city?.trim() ||
        !sp.state?.trim()
      ) {
        return NextResponse.json(
          {
            error:
              "Please complete required profile fields (display name, overview, city, state) before submitting.",
          },
          { status: 400 }
        );
      }

      if (liveCatSlug === "doctor") {
        const docCheck = validateDoctorSubmission({
          displayName: sp.display_name,
          overview: sp.overview,
          city: sp.city,
          state: sp.state,
          fieldValues: stagedSnapshot.fieldValues ?? {},
        });
        if (!docCheck.ok) {
          return NextResponse.json(
            { error: docCheck.errors[0], issues: docCheck.errors },
            { status: 400 }
          );
        }
      } else if (liveCatSlug === "individual") {
        const indCheck = validateIndividualSubmission({
          displayName: sp.display_name,
          overview: sp.overview,
          city: sp.city,
          state: sp.state,
          fieldValues: stagedSnapshot.fieldValues ?? {},
        });
        if (!indCheck.ok) {
          return NextResponse.json(
            { error: indCheck.errors[0], issues: indCheck.errors },
            { status: 400 }
          );
        }
      } else if (liveCatSlug === "brand") {
        const brandCheck = validateBrandSubmission({
          displayName: sp.display_name,
          overview: sp.overview,
          city: sp.city,
          state: sp.state,
          fieldValues: stagedSnapshot.fieldValues ?? {},
        });
        if (!brandCheck.ok) {
          return NextResponse.json(
            { error: brandCheck.errors[0], issues: brandCheck.errors },
            { status: 400 }
          );
        }
      } else if (liveCatSlug === "iac") {
        const iacCheck = validateIacSubmission({
          displayName: sp.display_name,
          tagline: sp.tagline,
          overview: sp.overview,
          description: sp.description,
          city: sp.city,
          state: sp.state,
          country: sp.country,
          logoUrl: sp.logo_url,
          fieldValues: stagedSnapshot.fieldValues ?? {},
          sections: stagedSnapshot.sections,
        });
        if (!iacCheck.ok) {
          return NextResponse.json(
            { error: iacCheck.errors[0], issues: iacCheck.errors },
            { status: 400 }
          );
        }
      } else if (liveCatSlug === "wka") {
        const wkaCheck = validateWkaSubmission({
          displayName: sp.display_name,
          tagline: sp.tagline,
          overview: sp.overview,
          description: sp.description,
          city: sp.city,
          state: sp.state,
          country: sp.country,
          logoUrl: sp.logo_url,
          fieldValues: stagedSnapshot.fieldValues ?? {},
          sections: stagedSnapshot.sections,
        });
        if (!wkaCheck.ok) {
          return NextResponse.json(
            { error: wkaCheck.errors[0], issues: wkaCheck.errors },
            { status: 400 }
          );
        }
      }

      const { data: maxRevRows } = await admin
        .from("profile_revisions")
        .select("revision_number")
        .eq("profile_id", id)
        .order("revision_number", { ascending: false })
        .limit(1);

      const nextRev = ((maxRevRows?.[0]?.revision_number as number | undefined) ?? 0) + 1;
      const nowIso = new Date().toISOString();

      const { data: revisionRow, error: revErr } = await admin
        .from("profile_revisions")
        .insert({
          profile_id: id,
          revision_number: nextRev,
          reason: "edit_request_submission",
          created_by: ctx.userId,
          snapshot_json: stagedSnapshot,
        })
        .select("id")
        .single();

      if (revErr || !revisionRow) {
        return NextResponse.json(
          { error: "Failed to save revision for updated profile submission." },
          { status: 500 }
        );
      }

      const { data: updatedReq, error: reqUpdErr } = await admin
        .from("profile_edit_requests")
        .update({
          status: "submitted",
          submitted_at: nowIso,
          revision_id: revisionRow.id,
          staged_snapshot_json: stagedSnapshot,
        })
        .eq("id", activeReq.id)
        .eq("contributor_id", ctx.userId)
        .in("status", UNLOCKED_EDIT_REQUEST_STATUSES)
        .select("id")
        .maybeSingle();

      if (reqUpdErr || !updatedReq) {
        return NextResponse.json(
          { error: "Edit request state changed concurrently." },
          { status: 409 }
        );
      }

      await admin
        .from("correction_notes")
        .update({ is_resolved: true, resolved_at: nowIso })
        .eq("profile_id", id)
        .eq("is_resolved", false);

      await admin.from("submission_events").insert({
        profile_id: id,
        actor_id: ctx.userId,
        actor_role: "contributor",
        event_type: "edit_resubmitted",
        from_status: activeReq.status,
        to_status: "submitted",
        note: `Submitted updated profile changes for reapproval (Revision #${nextRev}).`,
      });

      await dispatchNotification({
        userId: ctx.userId,
        profileId: id,
        type: "profile_edit_submitted",
        title: "Updated Profile Submitted for Reapproval",
        message: `Your updates to "${sp.display_name}" (${liveProfile.biznex_id}) have been submitted for Admin review. Editing is now locked while the existing approved version remains public.`,
        actionUrl: `/dashboard/profiles/${id}/edit`,
        recipientEmail: ctx.email,
      });

      const { data: adminRoles } = await admin
        .from("user_roles")
        .select("user_id")
        .in("role", ["admin", "super_admin"])
        .limit(10);
      const adminIds = Array.from(new Set((adminRoles ?? []).map((r) => r.user_id).filter(Boolean)));
      for (const adminUid of adminIds) {
        if (adminUid !== ctx.userId) {
          await dispatchNotification({
            userId: adminUid,
            profileId: id,
            type: "admin_profile_edit_submitted",
            title: "Updated Profile Awaiting Reapproval",
            message: `Contributor submitted updated details for "${sp.display_name}" (${liveProfile.biznex_id}). Compare changes and approve in Admin Profiles.`,
            actionUrl: `/admin/profiles/${id}`,
          });
        }
      }

      await logAuditEvent({
        actorId: ctx.userId,
        actorRole: "contributor",
        action: "profile.edit_submission.submitted",
        entityType: "profile_edit_request",
        entityId: activeReq.id,
        details: {
          profileId: id,
          contributorId: ctx.userId,
          previousStatus: activeReq.status,
          newStatus: "submitted",
          revisionNumber: nextRev,
          timestamp: nowIso,
        },
        ipAddress: ip,
      });

      return NextResponse.json({
        ok: true,
        staged: true,
        revisionNumber: nextRev,
        displayName: sp.display_name,
        biznexId: liveProfile.biznex_id,
      });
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
