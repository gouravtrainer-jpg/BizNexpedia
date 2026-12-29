import { getEmailSenderConfig, sendTransactionalEmail } from "@/lib/email/resend";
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
 * Dispatches transactional email ONLY when RESEND_API_KEY and EMAIL_FROM are explicitly configured.
 */
export async function dispatchNotification(input: NotificationInput): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  let admin: ReturnType<typeof createAdminClient> | null = null;
  try {
    admin = createAdminClient();
  } catch (err) {
    console.error("[notifications] Admin client unavailable:", err instanceof Error ? err.message : err);
    return;
  }

  const senderConfig = getEmailSenderConfig();
  let recipientEmail = input.recipientEmail?.trim() || "";

  if (senderConfig.configured && !recipientEmail) {
    try {
      const profileQuery = admin.from("user_profiles") as unknown as {
        select?: (cols: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => PromiseLike<{ data?: { email?: string | null } | null }>;
          };
        };
      };
      if (typeof profileQuery?.select === "function") {
        const { data: userProfile } = await profileQuery
          .select("email")
          .eq("id", input.userId)
          .maybeSingle();
        recipientEmail = userProfile?.email?.trim() || "";
      }
    } catch {
      recipientEmail = "";
    }
  }

  let emailStatus: "not_configured" | "sent" | "failed" = "not_configured";

  if (senderConfig.configured && recipientEmail) {
    const baseAppUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://biznexpedia.com")
      .trim()
      .replace(/\/+$/, "");
    const absoluteActionUrl =
      input.actionUrl && input.actionUrl.startsWith("/")
        ? `${baseAppUrl}${input.actionUrl}`
        : input.actionUrl;
    const textBody = [
      input.title,
      "",
      input.message,
      ...(absoluteActionUrl ? ["", `View details: ${absoluteActionUrl}`] : []),
    ].join("\n");

    const emailResult = await sendTransactionalEmail({
      to: recipientEmail,
      subject: `[BizNexpedia] ${input.title}`,
      text: textBody,
    });
    emailStatus = emailResult.sent ? "sent" : "failed";
  }

  try {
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
