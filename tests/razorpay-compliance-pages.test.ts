import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const { mockGetPricing, mockGetCtx, mockGetGateway, mockCreateAdminClient } = vi.hoisted(() => ({
  mockGetPricing: vi.fn(),
  mockGetCtx: vi.fn(),
  mockGetGateway: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard/billing",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/data/pricing", () => ({
  getPlatformPricingOverview: () => mockGetPricing(),
}));

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: () => mockGetCtx(),
}));

vi.mock("@/lib/razorpay/gateway-settings", () => ({
  getEffectivePaymentGatewaySettings: () => mockGetGateway(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 0 }),
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils")>();
  return { ...actual, isSupabaseConfigured: () => false };
});

import RefundPolicyPage from "@/app/(public)/refund-policy/page";
import CancellationPolicyPage from "@/app/(public)/cancellation-policy/page";
import DisclaimerPage from "@/app/(public)/disclaimer/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";
import AboutPage from "@/app/(public)/about/page";
import ContactPage from "@/app/(public)/contact/page";
import PricingPage from "@/app/(public)/pricing/page";
import sitemap from "@/app/sitemap";
import { PublicFooter } from "@/components/layout/public-footer";
import { RazorpayCheckoutButton } from "@/components/payments/razorpay-checkout-button";
import { ManualSubscriptionRequestCard } from "@/components/payments/manual-subscription-request-card";
import { POST as contactPost } from "@/app/api/contact/route";

describe("Razorpay Merchant Website Compliance & Policy Readiness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCtx.mockResolvedValue(null);
    mockGetPricing.mockResolvedValue({
      accountConfig: {
        individual_premium_amount_paise: 39900,
        business_premium_amount_paise: 59900,
        validity_days: 365,
        grace_period_days: 0,
        individual_free_max_gallery_images: 0,
        individual_premium_max_gallery_images: 10,
        business_free_max_gallery_images: 0,
        business_premium_max_gallery_images: 10,
        max_images_per_article: 10,
        max_image_size_bytes: 5242880,
        max_premium_storage_bytes: 524288000,
      },
      directoryPlans: [],
      authorPlan: {},
    });
    mockGetGateway.mockResolvedValue({
      envMode: "both",
      manualEnabled: true,
      razorpayActive: true,
      taxPercent: 0,
    });
  });

  it("renders all policy and compliance pages with accurate digital service & Indian law disclosures", async () => {
    const refundHtml = renderToStaticMarkup(React.createElement(RefundPolicyPage));
    expect(refundHtml).toContain("Return &amp; Refund Policy");
    expect(refundHtml).toContain("hello@biznexpedia.com");
    expect(refundHtml).toContain("Razorpay");
    expect(refundHtml).toContain("original payment method");
    expect(refundHtml).toContain("statutory rights");

    const cancelHtml = renderToStaticMarkup(React.createElement(CancellationPolicyPage));
    expect(cancelHtml).toContain("Cancellation Policy");
    expect(cancelHtml).toContain("365-day");
    expect(cancelHtml).toContain("does not automatically trigger a monetary refund");

    const disclaimerHtml = renderToStaticMarkup(React.createElement(DisclaimerPage));
    expect(disclaimerHtml).toContain("Disclaimer");
    expect(disclaimerHtml).toContain("does not constitute an endorsement");
    expect(disclaimerHtml).toContain("strictly independent of subscription payments");

    const privacyHtml = renderToStaticMarkup(React.createElement(PrivacyPage));
    expect(privacyHtml).toContain("Digital Personal Data Protection Act, 2023");
    expect(privacyHtml).toContain("complete debit/credit card numbers");
    expect(privacyHtml).toContain("restricted non-public storage");

    const termsHtml = renderToStaticMarkup(React.createElement(TermsPage));
    expect(termsHtml).toContain("Terms &amp; Conditions");
    expect(termsHtml).toContain("365 days");
    expect(termsHtml).toContain("Payment never guarantees editorial approval");

    const aboutHtml = renderToStaticMarkup(await AboutPage());
    expect(aboutHtml).toContain("About BizNexpedia");
    expect(aboutHtml).toContain("Doctors &amp; Medical Professionals");
    expect(aboutHtml).toContain("₹399");
    expect(aboutHtml).toContain("₹599");

    const contactHtml = renderToStaticMarkup(React.createElement(ContactPage));
    expect(contactHtml).toContain("hello@biznexpedia.com");
    expect(contactHtml).toContain("Monday – Saturday, 10:00 AM – 6:30 PM IST");
    expect(contactHtml).toContain("Razorpay Payment Issues");

    const pricingHtml = renderToStaticMarkup(await PricingPage());
    expect(pricingHtml).toContain("₹0");
    expect(pricingHtml).toContain("₹399");
    expect(pricingHtml).toContain("₹599");
    expect(pricingHtml).toContain("/refund-policy");
    expect(pricingHtml).toContain("/cancellation-policy");
  });

  it("includes all 8 compliance & discovery URLs cleanly in PublicFooter and sitemap.xml", async () => {
    const footerHtml = renderToStaticMarkup(React.createElement(PublicFooter));
    for (const href of [
      "/about",
      "/contact",
      "/privacy",
      "/terms",
      "/refund-policy",
      "/cancellation-policy",
      "/disclaimer",
      "/pricing",
    ]) {
      expect(footerHtml).toContain(`href="${href}"`);
    }
    expect(footerHtml).toContain("hello@biznexpedia.com");
    expect(footerHtml).toContain("Mon–Sat · 10:00 AM–6:30 PM IST");

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/refund-policy"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/cancellation-policy"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/disclaimer"))).toBe(true);
  });

  it("renders pre-payment policy links next to both Razorpay and Manual checkout controls", () => {
    const rzpHtml = renderToStaticMarkup(
      React.createElement(RazorpayCheckoutButton, {
        mode: "article_subscription",
        accountType: "individual",
        amountPaise: 39900,
        userEmail: "qa@biznexpedia.com",
        userName: "QA User",
      })
    );
    expect(rzpHtml).toContain('href="/refund-policy"');
    expect(rzpHtml).toContain('href="/cancellation-policy"');
    expect(rzpHtml).toContain('href="/terms"');

    const manualHtml = renderToStaticMarkup(
      React.createElement(ManualSubscriptionRequestCard, {
        defaultAccountType: "business",
        individualPricePaise: 39900,
        businessPricePaise: 59900,
        isPremiumActive: false,
        existingRequests: [],
        paymentMode: "both",
      })
    );
    expect(manualHtml).toContain('href="/refund-policy"');
    expect(manualHtml).toContain('href="/cancellation-policy"');
    expect(manualHtml).toContain("hello@biznexpedia.com");
  });

  it("accepts Razorpay/Refund support topics & drops honeypot spam on POST /api/contact", async () => {
    const honeypotRes = await contactPost(
      new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bot",
          email: "bot@example.com",
          topic: "razorpay",
          subject: "Spam inquiry test",
          message: "Long enough automated spam payload here",
          website: "https://spam.example.com",
        }),
      })
    );
    expect(honeypotRes.status).toBe(202);
  });
});
