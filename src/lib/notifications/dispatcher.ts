import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/utils";

interface NotificationInput {
  userId: string;
  profileId?: string | null;
  type: string;
  title: string;
  message: string;
  actionUrl?: string;
  recipientEmail?: string;
}

/**
 * Records an in-app notification in PostgreSQL.
 * Dispatches transactional email ONLY when RESEND_API_KEY is explicitly configured.
 */
export async function dispatchNotification(input: NotificationInput): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();
  const emailConfigured = Boolean(resendKey && emailFrom && input.recipientEmail);

  let emailStatus: "not_configured" | "sent" | "failed" = "not_configured";

  if (emailConfigured) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [input.recipientEmail],
          subject: `[BizNexpedia] ${input.title}`,
          text: `${input.title}\n\n${input.message}`,
        }),
      });
      emailStatus = resp.ok ? "sent" : "failed";
    } catch {
      emailStatus = "failed";
    }
  }

  try {
    const admin = createAdminClient();
    await admin.from("notifications").insert({
      user_id: input.userId,
      profile_id: input.profileId ?? null,
      type: input.type,
      title: input.title,
      message: input.message,
      action_url: input.actionUrl ?? "",
      is_read: false,
      email_status: emailStatus,
    });
  } catch (err) {
    console.error("[notifications] Insert failed:", err instanceof Error ? err.message : err);
  }
}
