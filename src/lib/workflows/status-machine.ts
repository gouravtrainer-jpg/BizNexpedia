import type {
  EditorialStatus,
  PaymentStatus,
  PublicationStatus,
  SubscriptionStatus,
  VerificationStatus,
} from "@/types/database";

/**
 * Valid server-enforced transitions for the five independent profile dimensions.
 * Payment status and Verification status never automatically approve or publish a profile.
 */

const EDITORIAL_TRANSITIONS: Record<EditorialStatus, EditorialStatus[]> = {
  draft: ["submitted"],
  submitted: ["under_review", "changes_requested", "approved", "rejected"],
  under_review: ["changes_requested", "approved", "rejected"],
  changes_requested: ["submitted"],
  approved: ["under_review", "changes_requested"],
  rejected: ["changes_requested"],
};

const PUBLICATION_TRANSITIONS: Record<PublicationStatus, PublicationStatus[]> = {
  unpublished: ["published", "suspended", "archived"],
  published: ["unpublished", "suspended", "archived"],
  suspended: ["unpublished", "published", "archived"],
  archived: ["unpublished"],
};

const VERIFICATION_TRANSITIONS: Record<VerificationStatus, VerificationStatus[]> = {
  not_requested: ["pending"],
  pending: ["verified", "rejected", "more_info_required"],
  more_info_required: ["pending", "verified", "rejected"],
  verified: ["more_info_required", "rejected"],
  rejected: ["pending"],
};

const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  not_required: ["pending"],
  pending: ["paid", "failed"],
  failed: ["pending", "paid"],
  paid: ["refunded"],
  refunded: ["pending"],
};

const SUBSCRIPTION_TRANSITIONS: Record<SubscriptionStatus, SubscriptionStatus[]> = {
  not_applicable: ["active"],
  active: ["expiring", "expired", "cancelled"],
  expiring: ["active", "expired", "cancelled"],
  expired: ["active", "cancelled"],
  cancelled: ["active"],
};

export function canTransitionEditorial(from: EditorialStatus, to: EditorialStatus): boolean {
  if (from === to) return false;
  return EDITORIAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionPublication(
  from: PublicationStatus,
  to: PublicationStatus,
  editorialStatus: EditorialStatus,
  options?: { isPaidRequired?: boolean; paymentStatus?: PaymentStatus; subscriptionStatus?: SubscriptionStatus }
): { allowed: boolean; reason?: string } {
  if (from === to) {
    return { allowed: false, reason: `Profile is already ${to}.` };
  }
  if (!PUBLICATION_TRANSITIONS[from]?.includes(to)) {
    return { allowed: false, reason: `Invalid publication transition from ${from} to ${to}.` };
  }
  if (to === "published") {
    if (editorialStatus !== "approved") {
      return {
        allowed: false,
        reason: "Unreviewed or unapproved profiles cannot be published. Editorial status must be approved.",
      };
    }
    if (options?.isPaidRequired) {
      if (options.paymentStatus !== "paid") {
        return {
          allowed: false,
          reason: "Paid category profile requires confirmed payment before publishing.",
        };
      }
      if (options.subscriptionStatus === "expired" || options.subscriptionStatus === "cancelled") {
        return {
          allowed: false,
          reason: "Cannot publish while subscription is expired or cancelled.",
        };
      }
    }
  }
  return { allowed: true };
}

export function canTransitionVerification(from: VerificationStatus, to: VerificationStatus): boolean {
  if (from === to) return false;
  return VERIFICATION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) return true; // idempotent webhook updates allowed
  return PAYMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionSubscription(from: SubscriptionStatus, to: SubscriptionStatus): boolean {
  if (from === to) return false;
  return SUBSCRIPTION_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Generates a URL-safe SEO slug with a short collision-resistant suffix when needed.
 */
export function slugifyProfileName(name: string, suffix?: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);

  const safeBase = base || "profile";
  return suffix ? `${safeBase}-${suffix}` : safeBase;
}
