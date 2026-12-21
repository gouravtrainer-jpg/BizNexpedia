import { describe, expect, it } from "vitest";
import {
  canTransitionEditorial,
  canTransitionPayment,
  canTransitionPublication,
  canTransitionSubscription,
  canTransitionVerification,
  slugifyProfileName,
} from "@/lib/workflows/status-machine";
import { formatInrFromPaise } from "@/lib/india/constants";

describe("Independent Status Dimension State Machines", () => {
  it("enforces valid editorial transitions and blocks skipping review", () => {
    expect(canTransitionEditorial("draft", "submitted")).toBe(true);
    expect(canTransitionEditorial("draft", "approved")).toBe(false);
    expect(canTransitionEditorial("submitted", "under_review")).toBe(true);
    expect(canTransitionEditorial("under_review", "changes_requested")).toBe(true);
    expect(canTransitionEditorial("changes_requested", "submitted")).toBe(true);
    expect(canTransitionEditorial("under_review", "approved")).toBe(true);
    expect(canTransitionEditorial("rejected", "approved")).toBe(false);
  });

  it("blocks publishing unapproved profiles even if paid", () => {
    const unapproved = canTransitionPublication("unpublished", "published", "submitted", {
      isPaidRequired: true,
      paymentStatus: "paid",
      subscriptionStatus: "active",
    });
    expect(unapproved.allowed).toBe(false);

    const unpaidPaidCategory = canTransitionPublication("unpublished", "published", "approved", {
      isPaidRequired: true,
      paymentStatus: "pending",
    });
    expect(unpaidPaidCategory.allowed).toBe(false);

    const validPublish = canTransitionPublication("unpublished", "published", "approved", {
      isPaidRequired: true,
      paymentStatus: "paid",
      subscriptionStatus: "active",
    });
    expect(validPublish.allowed).toBe(true);
  });

  it("keeps verification independent of payment and enforces valid transitions", () => {
    expect(canTransitionVerification("not_requested", "pending")).toBe(true);
    expect(canTransitionVerification("not_requested", "verified")).toBe(false);
    expect(canTransitionVerification("pending", "more_info_required")).toBe(true);
    expect(canTransitionVerification("more_info_required", "verified")).toBe(true);
  });

  it("supports idempotent payment updates and valid subscription transitions", () => {
    expect(canTransitionPayment("pending", "paid")).toBe(true);
    expect(canTransitionPayment("paid", "paid")).toBe(true);
    expect(canTransitionPayment("paid", "refunded")).toBe(true);
    expect(canTransitionSubscription("active", "expiring")).toBe(true);
    expect(canTransitionSubscription("expiring", "expired")).toBe(true);
    expect(canTransitionSubscription("expired", "active")).toBe(true);
  });

  it("formats INR paise and generates clean SEO slugs", () => {
    expect(formatInrFromPaise(199900)).toBe("₹1,999");
    expect(slugifyProfileName("Tata Consultancy Services Ltd.", "ind01")).toBe(
      "tata-consultancy-services-ltd-ind01"
    );
  });
});
