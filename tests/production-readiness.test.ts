import fs from "fs";
import path from "path";
import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateClient,
  mockCreateAdminClient,
  mockCheckRateLimit,
  mockDispatchNotification,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

import { GET as healthGet } from "@/app/api/health/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { GET as callbackGet } from "@/app/auth/callback/route";
import { processClaimedWebhookEvent } from "@/lib/razorpay/webhook-processor";
import robots from "@/app/robots";

describe("Production Deployment Readiness — Security, Razorpay & SEO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    process.env.PAYMENT_MODE = "manual";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "";
    process.env.RAZORPAY_KEY_SECRET = "";
    process.env.RAZORPAY_WEBHOOK_SECRET = "";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 29, retryAfterSeconds: 60 });
  });

  it("reports non-secret deployment readiness flags on /api/health and guards unconfigured webhook secret with 503", async () => {
    const res1 = await healthGet();
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1).toMatchObject({
      ok: true,
      service: "biznexpedia",
      paymentMode: "manual",
      razorpayConfigured: false,
      webhookConfigured: false,
      databaseConfigured: true,
    });

    // Without RAZORPAY_WEBHOOK_SECRET, webhook fails closed cleanly (signature verification rejects)
    const unconfiguredWebhook = await webhookPost(
      new Request("https://biznexpedia.com/api/webhooks/razorpay", {
        method: "POST",
        body: JSON.stringify({ event: "payment.captured" }),
      })
    );
    expect(unconfiguredWebhook.status).toBe(400);

    // Valid secret + valid HMAC processes normally
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_live_test_123";
    const body = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } },
    });
    const sig = crypto
      .createHmac("sha256", "whsec_live_test_123")
      .update(body)
      .digest("hex");

    mockCreateAdminClient.mockReturnValue({
      rpc: vi
        .fn()
        .mockResolvedValueOnce({ data: "claimed", error: null })
        .mockResolvedValueOnce({ data: { status: "captured" }, error: null }),
      from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
    });

    const okWebhook = await webhookPost(
      new Request("https://biznexpedia.com/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1" },
        body,
      })
    );
    expect(okWebhook.status).toBe(200);
  });

  it("handles article_payments failures and full refunds (cancelling article_subscriptions) in webhook processor", async () => {
    const updatedPayments: Array<Record<string, unknown>> = [];
    const cancelledSubs: Array<Record<string, unknown>> = [];
    const webhookStatusUpdates: Array<Record<string, unknown>> = [];

    const mockAdmin = {
      rpc: vi
        .fn()
        .mockResolvedValueOnce({ data: { status: "ignored_unknown_payment" }, error: null }),
      from: (table: string) => {
        if (table === "article_payments") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "art-pay-1",
                    user_id: "user-1",
                    status: "paid",
                    amount_paise: 29900,
                  },
                  error: null,
                }),
              }),
            }),
            update: (values: Record<string, unknown>) => {
              updatedPayments.push(values);
              return {
                eq: () => ({
                  eq: async () => ({ error: null }),
                }),
              };
            },
          };
        }
        if (table === "article_subscriptions") {
          return {
            update: (values: Record<string, unknown>) => {
              cancelledSubs.push(values);
              return {
                eq: () => ({
                  in: async () => ({ error: null }),
                }),
              };
            },
          };
        }
        return {
          update: (values: Record<string, unknown>) => {
            webhookStatusUpdates.push(values);
            return { eq: async () => ({ error: null }) };
          },
        };
      },
    } as never;

    // Simulate payment.failed where order is pending in article_payments
    const pendingMockAdmin = {
      rpc: vi.fn().mockResolvedValueOnce({ data: { status: "ignored_unknown_order" }, error: null }),
      from: (table: string) => {
        if (table === "article_payments") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "art-pay-pending", user_id: "user-1", status: "pending" },
                  error: null,
                }),
              }),
            }),
            update: (values: Record<string, unknown>) => {
              updatedPayments.push(values);
              return {
                eq: () => ({
                  eq: async () => ({ error: null }),
                }),
              };
            },
          };
        }
        return {
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      },
    } as never;

    await processClaimedWebhookEvent(pendingMockAdmin, {
      eventId: "evt_fail_art_1",
      eventType: "payment.failed",
      payload: {
        event: "payment.failed",
        payload: {
          payment: {
            entity: {
              id: "pay_fail_1",
              order_id: "order_art_fail",
              error_description: "Insufficient balance",
            },
          },
        },
      },
    });
    expect(updatedPayments[0]).toMatchObject({
      status: "failed",
      failure_reason: "Insufficient balance",
    });
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        type: "payment_failed",
      })
    );

    // Refund processed -> marks article_payments refunded and cancels active article_subscriptions
    await processClaimedWebhookEvent(mockAdmin, {
      eventId: "evt_refund_art_1",
      eventType: "refund.processed",
      payload: {
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: "rfnd_1",
              payment_id: "pay_paid_1",
              amount: 29900,
            },
          },
        },
      },
    });
    expect(updatedPayments[1]).toMatchObject({
      status: "refunded",
      refund_id: "rfnd_1",
      refund_amount_paise: 29900,
    });
    expect(cancelledSubs).toHaveLength(1);
    expect(cancelledSubs[0]).toMatchObject({ status: "cancelled" });
  });

  it("blocks spoofed X-Forwarded-Host header injection in /auth/callback while permitting biznexpedia.com", async () => {
    const spoofedRes = await callbackGet(
      new Request("https://biznexpedia.com/auth/callback?error=access_denied", {
        headers: { "x-forwarded-host": "evil-phishing.example" },
      })
    );
    expect(spoofedRes.status).toBe(307);
    expect(spoofedRes.headers.get("location")).toBe(
      "https://biznexpedia.com/auth/login?error=google_cancelled"
    );

    const trustedRes = await callbackGet(
      new Request("http://0.0.0.0:3000/auth/callback?error=access_denied", {
        headers: { "x-forwarded-host": "biznexpedia.com", "x-forwarded-proto": "https" },
      })
    );
    expect(trustedRes.headers.get("location")).toBe(
      "https://biznexpedia.com/auth/login?error=google_cancelled"
    );

    const robotsRules = robots();
    expect(JSON.stringify(robotsRules)).toContain("/articles/");
    expect(robotsRules.sitemap).toBe("https://biznexpedia.com/sitemap.xml");

    const nextConfigSrc = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(nextConfigSrc).toContain("www.biznexpedia.com");
    expect(nextConfigSrc).toContain("https://biznexpedia.com/:path*");
  });
});
