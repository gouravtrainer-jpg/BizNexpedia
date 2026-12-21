import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["contributor", "editor", "admin", "super_admin"]),
  action: z.enum(["grant", "revoke"]),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ctx.isSuperAdmin) {
    return NextResponse.json(
      { error: "Only Super Administrators can modify roles." },
      { status: 403 }
    );
  }

  const parsed = roleSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { userId, role, action } = parsed.data;
  if (userId === ctx.userId && role === "super_admin" && action === "revoke") {
    return NextResponse.json(
      { error: "Cannot revoke your own super_admin role." },
      { status: 400 }
    );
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

  if (action === "grant") {
    const res = await admin
      .from("user_roles")
      .upsert({ user_id: userId, role, assigned_by: ctx.userId }, { onConflict: "user_id,role" });
    if (res?.error) {
      return NextResponse.json(
        { error: "Unable to grant role for target user." },
        { status: res.error.code === "23503" ? 404 : 500 }
      );
    }
  } else {
    const res = await admin.from("user_roles").delete().eq("user_id", userId).eq("role", role);
    if (res?.error) {
      return NextResponse.json(
        { error: "Unable to revoke role for target user." },
        { status: 500 }
      );
    }
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "super_admin",
    action: `admin.role.${action}`,
    entityType: "user_roles",
    entityId: userId,
    details: { role },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true });
}
