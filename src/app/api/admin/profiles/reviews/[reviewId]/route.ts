import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reviewActionSchema = z.object({
  action: z.enum(["approve", "reject", "delete"]),
});

async function getModDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ reviewId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:profile:review-mod:${auth.ctx.userId}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { reviewId } = await params;
  if (!UUID_RE.test(reviewId)) {
    return NextResponse.json({ error: "Invalid review ID" }, { status: 400 });
  }

  const parsed = reviewActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid moderation action" }, { status: 400 });
  }

  const { action } = parsed.data;
  const db = await getModDb();

  if (action === "delete") {
    const { error } = await db.from("reviews").delete().eq("id", reviewId);
    if (error) {
      return NextResponse.json({ error: "Failed to delete profile review" }, { status: 500 });
    }
  } else {
    const nextStatus = action === "approve" ? "approved" : "rejected";
    const { data: revRow, error } = await db
      .from("reviews")
      .update({
        status: nextStatus,
        moderated_by: auth.ctx.userId,
      })
      .eq("id", reviewId)
      .select("id, profile_id, author_user_id")
      .maybeSingle();

    if (error || !revRow) {
      return NextResponse.json({ error: "Failed to update profile review status" }, { status: 500 });
    }

    if (revRow.author_user_id) {
      try {
        await dispatchNotification({
          userId: revRow.author_user_id,
          profileId: revRow.profile_id,
          type: `profile_review_${action}`,
          title: `Profile Review ${nextStatus === "approved" ? "Approved" : "Declined"}`,
          message: `Your profile review status was updated to "${nextStatus}".`,
          actionUrl: "/explore",
        });
      } catch {
        // Non-fatal
      }
    }
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `admin.profile_review.${action}`,
    entityType: "review",
    entityId: reviewId,
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true });
}
