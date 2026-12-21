import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { logAuditEvent } from "@/lib/security/audit";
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
    return NextResponse.json({ error: "Invalid subscription ID" }, { status: 400 });
  }
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }
  const { data: sub } = await admin
    .from("subscriptions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!sub) {
    return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
  }

  const now = new Date();
  const newEnd = new Date(now.getTime() + 365 * 86400_000);

  await admin
    .from("subscriptions")
    .update({
      status: "active",
      starts_at: now.toISOString(),
      ends_at: newEnd.toISOString(),
      expired_processed_at: null,
      cancelled_at: null,
    })
    .eq("id", id);

  await admin
    .from("profiles")
    .update({ subscription_status: "active" })
    .eq("id", sub.profile_id);

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "admin.subscription.reactivate",
    entityType: "subscription",
    entityId: id,
    details: { profileId: sub.profile_id, newEndsAt: newEnd.toISOString() },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true, endsAt: newEnd.toISOString() });
}
