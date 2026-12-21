import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/utils";

interface AuditInput {
  actorId?: string | null;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function logAuditEvent(input: AuditInput): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  try {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: input.actorId ?? null,
      actor_role: input.actorRole ?? "system",
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      details_json: input.details ?? {},
      ip_address: input.ipAddress ?? "",
    });
  } catch (err) {
    console.error("[audit_logs] Failed to record audit event:", err instanceof Error ? err.message : err);
  }
}
