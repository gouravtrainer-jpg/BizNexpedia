import { NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountSubscriptionConfig } from "@/lib/subscriptions/account-entitlements";
import { evaluateSubscriptionLifecycle } from "@/lib/subscriptions/expiry-processor";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";

function verifyCronAuth(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: "Unauthorized cron invocation" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.warn("[POST /api/cron/subscriptions] Service client unavailable.");
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }
  const now = new Date();

  const { data: rulesRow } = await admin
    .from("admin_settings")
    .select("setting_value")
    .eq("setting_key", "subscription_rules")
    .maybeSingle();

  const rawRules = (rulesRow?.setting_value ?? {}) as {
    reminder_days_before_expiry?: number[];
    grace_period_days?: number;
    auto_unpublish_on_expiry?: boolean;
  };

  const rules = {
    reminderDaysBeforeExpiry: rawRules.reminder_days_before_expiry ?? [30, 7, 1],
    gracePeriodDays: Number(rawRules.grace_period_days ?? 7),
    autoUnpublishOnExpiry: rawRules.auto_unpublish_on_expiry ?? true,
  };

  const { data: subs } = await admin
    .from("subscriptions")
    .select("*, profile:profiles(id, display_name, publication_status, category:categories(is_paid_required)), user:user_profiles(email)")
    .in("status", ["active", "expiring"]);

  let remindersSent = 0;
  let expiredCount = 0;
  let unpublishedCount = 0;

  for (const sub of subs ?? []) {
    const outcome = evaluateSubscriptionLifecycle(
      {
        status: sub.status,
        endsAt: sub.ends_at,
        lastReminderSentAt: sub.last_reminder_sent_at,
      },
      now,
      rules
    );

    const profileObj = Array.isArray(sub.profile) ? sub.profile[0] : sub.profile;
    const catObj = Array.isArray(profileObj?.category)
      ? profileObj.category[0]
      : profileObj?.category;
    const userObj = Array.isArray(sub.user) ? sub.user[0] : sub.user;
    const userEmail = (userObj as { email?: string } | null)?.email;

    if (outcome.nextStatus === "expired") {
      const { data: claimedExpire } = await admin
        .from("subscriptions")
        .update({ status: "expired", expired_processed_at: now.toISOString() })
        .eq("id", sub.id)
        .in("status", ["active", "expiring"])
        .select("id")
        .maybeSingle();

      if (!claimedExpire) {
        continue;
      }

      expiredCount += 1;

      const profileUpdates: Record<string, unknown> = {
        subscription_status: "expired",
      };

      if (
        outcome.shouldUnpublishProfile &&
        Boolean((catObj as { is_paid_required?: boolean } | null)?.is_paid_required) &&
        profileObj?.publication_status === "published"
      ) {
        profileUpdates.publication_status = "unpublished";
        unpublishedCount += 1;
      }

      await admin.from("profiles").update(profileUpdates).eq("id", sub.profile_id);

      await dispatchNotification({
        userId: sub.user_id,
        profileId: sub.profile_id,
        type: "subscription_expired",
        title: "Subscription Expired",
        message: `The listing subscription for "${profileObj?.display_name ?? "your profile"}" has expired. Renew in Billing to keep the profile published.`,
        actionUrl: "/dashboard/billing",
        recipientEmail: userEmail,
      });
    } else {
      if (outcome.nextStatus === "expiring") {
        await admin
          .from("subscriptions")
          .update({ status: "expiring" })
          .eq("id", sub.id)
          .eq("status", "active");
        await admin
          .from("profiles")
          .update({ subscription_status: "expiring" })
          .eq("id", sub.profile_id);
      }

      if (outcome.shouldSendReminder) {
        remindersSent += 1;
        await admin
          .from("subscriptions")
          .update({ last_reminder_sent_at: now.toISOString() })
          .eq("id", sub.id);

        await dispatchNotification({
          userId: sub.user_id,
          profileId: sub.profile_id,
          type: "renewal_reminder",
          title: "Subscription Renewal Reminder",
          message: `Your BizNexpedia plan for "${profileObj?.display_name ?? "your profile"}" is approaching expiry. Renew early to avoid interruption.`,
          actionUrl: "/dashboard/billing",
          recipientEmail: userEmail,
        });
      }
    }
  }

  // 2. Process Account & Author Media Subscriptions (reverts contacts to Free on expiry; never deletes approved articles or profiles)
  const artCfg = await getAccountSubscriptionConfig(admin);
  const artRules = {
    reminderDaysBeforeExpiry: rules.reminderDaysBeforeExpiry,
    gracePeriodDays: artCfg.grace_period_days,
    autoUnpublishOnExpiry: false,
  };
  const { data: artSubs } = await admin
    .from("article_subscriptions")
    .select("*, user:user_profiles(email)")
    .in("status", ["active", "expiring"]);

  let articleSubsExpired = 0;
  let articleSubsReminders = 0;

  for (const asub of artSubs ?? []) {
    const outcome = evaluateSubscriptionLifecycle(
      {
        status: asub.status,
        endsAt: asub.ends_at,
        lastReminderSentAt: asub.last_reminder_sent_at,
      },
      now,
      artRules
    );
    const uObj = Array.isArray(asub.user) ? asub.user[0] : asub.user;
    const uEmail = (uObj as { email?: string } | null)?.email;

    if (outcome.nextStatus === "expired") {
      const { data: claimedArtExp } = await admin
        .from("article_subscriptions")
        .update({ status: "expired", expired_processed_at: now.toISOString() })
        .eq("id", asub.id)
        .in("status", ["active", "expiring"])
        .select("id")
        .maybeSingle();
      if (!claimedArtExp) continue;

      articleSubsExpired += 1;
      await dispatchNotification({
        userId: asub.user_id,
        type: "article_subscription_expired",
        title: "Author Media Plan Expired",
        message:
          "Your Author Media subscription has expired. Existing published article images remain intact, while new photo uploads are paused until renewal.",
        actionUrl: "/dashboard/articles",
        recipientEmail: uEmail,
      });
    } else {
      if (outcome.nextStatus === "expiring") {
        await admin
          .from("article_subscriptions")
          .update({ status: "expiring" })
          .eq("id", asub.id)
          .eq("status", "active");
      }
      if (outcome.shouldSendReminder) {
        articleSubsReminders += 1;
        await admin
          .from("article_subscriptions")
          .update({ last_reminder_sent_at: now.toISOString() })
          .eq("id", asub.id);
        await dispatchNotification({
          userId: asub.user_id,
          type: "article_subscription_reminder",
          title: "Author Media Plan Renewal Reminder",
          message:
            "Your BizNexpedia Author Media subscription is nearing expiry. Renew in your Articles Workspace to keep photo uploads uninterrupted.",
          actionUrl: "/dashboard/articles",
          recipientEmail: uEmail,
        });
      }
    }
  }

  // 3. Auto-publish approved scheduled articles whose scheduled_for <= now
  const { data: dueScheduled } = await admin
    .from("articles")
    .select("id, title, slug, author_id")
    .eq("is_scheduled", true)
    .eq("editorial_status", "approved")
    .eq("publication_status", "unpublished")
    .is("deleted_at", null)
    .lte("scheduled_for", now.toISOString())
    .limit(50);

  let scheduledPublished = 0;
  for (const sched of dueScheduled ?? []) {
    const { data: pubOk } = await admin
      .from("articles")
      .update({
        publication_status: "published",
        published_at: now.toISOString(),
        is_scheduled: false,
      })
      .eq("id", sched.id)
      .eq("editorial_status", "approved")
      .eq("publication_status", "unpublished")
      .select("id")
      .maybeSingle();

    if (pubOk) {
      scheduledPublished += 1;
      try {
        await admin.from("article_events").insert({
          article_id: sched.id,
          actor_role: "system_cron",
          event_type: "publish",
          from_status: "unpublished",
          to_status: "published",
          note: "Automatically published on scheduled timestamp.",
        });
      } catch (evErr) {
        console.warn(
          "[POST /api/cron/subscriptions] Non-fatal article_events insert error:",
          evErr instanceof Error ? evErr.message : evErr
        );
      }
      await dispatchNotification({
        userId: sched.author_id,
        type: "article_published",
        title: "Scheduled Article Published Live",
        message: `Your scheduled article "${sched.title}" is now live on BizNexpedia.`,
        actionUrl: `/articles/${sched.slug}`,
      });
    }
  }

  await logAuditEvent({
    actorRole: "system_cron",
    action: "cron.subscriptions.processed",
    entityType: "subscription_batch",
    details: {
      remindersSent,
      expiredCount,
      unpublishedCount,
      articleSubsExpired,
      articleSubsReminders,
      scheduledPublished,
    },
  });

  return NextResponse.json({
    ok: true,
    processed: (subs ?? []).length,
    remindersSent,
    expiredCount,
    unpublishedCount,
    articleSubsExpired,
    articleSubsReminders,
    scheduledPublished,
  });
}

// Allow scheduled GET or POST invocations from Hostinger Cron or external schedulers with the same CRON_SECRET bearer check
export async function GET(request: Request) {
  return POST(request);
}
