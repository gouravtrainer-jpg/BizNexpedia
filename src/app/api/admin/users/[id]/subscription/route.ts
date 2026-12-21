import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { adminUserSubscriptionActionSchema } from "@/lib/validation/schemas";
import {
  adminActivateUserSubscription,
  adminExtendUserSubscription,
  adminRevokeUserSubscription,
} from "@/lib/subscriptions/admin-actions";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = adminUserSubscriptionActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subscription management request." },
      { status: 400 }
    );
  }

  try {
    createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const ipAddress = getClientIp(request);
  const adminRole = auth.ctx.roles[0] ?? "admin";
  const input = parsed.data;

  try {
    if (input.action === "activate") {
      const result = await adminActivateUserSubscription({
        targetUserId: id,
        adminUserId: auth.ctx.userId,
        adminRole,
        activationMethod: input.activationMethod,
        startDate: input.startDate,
        validityDays: input.validityDays,
        reason: input.reason,
        paymentAmountRupees: input.paymentAmountRupees,
        transactionRef: input.transactionRef,
        paymentDate: input.paymentDate,
        ipAddress,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json(result);
    }

    if (input.action === "extend") {
      const result = await adminExtendUserSubscription({
        targetUserId: id,
        adminUserId: auth.ctx.userId,
        adminRole,
        extensionDays: input.extensionDays,
        reason: input.reason,
        ipAddress,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json(result);
    }

    const result = await adminRevokeUserSubscription({
      targetUserId: id,
      adminUserId: auth.ctx.userId,
      adminRole,
      reason: input.reason,
      ipAddress,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[POST /api/admin/users/[id]/subscription] Unhandled error:", err);
    return NextResponse.json(
      { error: "Failed to process administrative subscription update." },
      { status: 500 }
    );
  }
}
