export interface SubscriptionEvaluationInput {
  status: "active" | "expiring" | "expired" | "cancelled" | "not_applicable";
  endsAt: string;
  lastReminderSentAt: string | null;
}

export interface SubscriptionRules {
  reminderDaysBeforeExpiry: number[];
  gracePeriodDays: number;
  autoUnpublishOnExpiry: boolean;
}

export interface SubscriptionEvaluationOutcome {
  nextStatus: "active" | "expiring" | "expired" | null;
  shouldSendReminder: boolean;
  shouldUnpublishProfile: boolean;
}

export function evaluateSubscriptionLifecycle(
  sub: SubscriptionEvaluationInput,
  now: Date,
  rules: SubscriptionRules
): SubscriptionEvaluationOutcome {
  if (sub.status === "cancelled" || sub.status === "expired" || sub.status === "not_applicable") {
    return { nextStatus: null, shouldSendReminder: false, shouldUnpublishProfile: false };
  }

  const endsAt = new Date(sub.endsAt);
  const graceCutoff = new Date(endsAt.getTime() + rules.gracePeriodDays * 86400_000);
  const msRemaining = endsAt.getTime() - now.getTime();
  const daysRemaining = Math.ceil(msRemaining / 86400_000);

  if (now.getTime() > graceCutoff.getTime()) {
    return {
      nextStatus: "expired",
      shouldSendReminder: false,
      shouldUnpublishProfile: rules.autoUnpublishOnExpiry,
    };
  }

  const maxReminderWindow = Math.max(0, ...rules.reminderDaysBeforeExpiry);
  if (daysRemaining <= maxReminderWindow) {
    const alreadyRemindedRecently =
      sub.lastReminderSentAt !== null &&
      now.getTime() - new Date(sub.lastReminderSentAt).getTime() < 23 * 3600_000;

    return {
      nextStatus: sub.status === "active" ? "expiring" : null,
      shouldSendReminder: !alreadyRemindedRecently,
      shouldUnpublishProfile: false,
    };
  }

  return { nextStatus: null, shouldSendReminder: false, shouldUnpublishProfile: false };
}
