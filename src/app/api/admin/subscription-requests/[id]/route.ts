import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { adminSubscriptionRequestActionSchema } from "@/lib/validation/schemas";
import { reviewManualSubscriptionRequest } from "@/lib/subscriptions/manual-requests";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid subscription request ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = adminSubscriptionRequestActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid decision payload." },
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

  try {
    const result = await reviewManualSubscriptionRequest({
      requestId: id,
      adminUserId: auth.ctx.userId,
      adminRole: auth.ctx.roles[0] ?? "admin",
      decision: parsed.data.decision,
      reason: parsed.data.reason,
      internalNotes: parsed.data.internalNotes,
      ipAddress: getClientIp(request),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Unable to review subscription request." },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      request: result.request,
      subscriptionId: result.subscriptionId ?? null,
    });
  } catch (err) {
    console.error("[POST /api/admin/subscription-requests/[id]] Error:", err);
    return NextResponse.json(
      { error: "Failed to process subscription request decision." },
      { status: 500 }
    );
  }
}
