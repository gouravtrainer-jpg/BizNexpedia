import crypto from "crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const {
  mockCtx,
  mockAdminClient,
  mockDispatchNotification,
  mockAuditLog,
  mockOrdersCreate,
  mockPaymentsFetch,
} = vi.hoisted(() => ({
  mockCtx: vi.fn(),
  mockAdminClient: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockAuditLog: vi.fn().mockResolvedValue(undefined),
  mockOrdersCreate: vi.fn(),
  mockPaymentsFetch: vi.fn(),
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

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockAuditLog(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 10, retryAfterSeconds: 0 }),
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/razorpay/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/razorpay/client")>();
  return {
    ...actual,
    getRazorpayInstance: () => ({
      orders: { create: mockOrdersCreate },
      payments: { fetch: mockPaymentsFetch },
    }),
  };
});

import { POST as accountOrderPost } from "@/app/api/articles/subscriptions/create-order/route";
import { POST as accountVerifyPost } from "@/app/api/articles/subscriptions/verify/route";
import { POST as paymentFailurePost } from "@/app/api/payments/failure/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { ContributorProfileCard } from "@/components/dashboard/contributor-profile-card";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import {
  computeEntitlementFromState,
  isProfileEntitledToPremiumBadge,
} from "@/lib/subscriptions/account-entitlements";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const PROFILE_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "order_live_test_12345";
const PAYMENT_ID = "pay_live_test_67890";

function signPayment(orderId: string, paymentId: string, secret = "rzp_secret_abc") {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function signWebhook(rawBody: string, secret = "whsec_secret_xyz") {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

function createLifecycleDb() {
  const state = {
    gatewayConfig: { manual_enabled: true, razorpay_enabled: true, tax_percent: 0 },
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
    profile: {
      id: PROFILE_ID,
      owner_user_id: USER_ID,
      biznex_id: "BNP-DOC-2026-001",
      display_name: "Dr. Ananya Sharma",
      category: { slug: "doctor" },
      deleted_at: null,
    },
    articlePayments: [] as Array<Record<string, unknown>>,
    articleSubscriptions: [] as Array<Record<string, unknown>>,
    processedEvents: new Set<string>(),
  };

  const client = {
    rpc: vi.fn(async (fnName: string, args: Record<string, unknown>) => {
      if (fnName === "claim_razorpay_webhook_event") {
        const eid = String(args.p_event_id);
        if (state.processedEvents.has(eid)) {
          return { data: "already_processed", error: null };
        }
        state.processedEvents.add(eid);
        return { data: "claimed", error: null };
      }
      if (fnName === "process_razorpay_payment_captured") {
        const order = state.articlePayments.find((p) => p.razorpay_order_id === args.p_order_id);
        if (!order) return { data: { status: "ignored_unknown_order" }, error: null };
        if (order.status !== "pending" && order.status !== "failed") {
          return {
            data: { status: "already_settled", scope: "article", paymentId: order.id },
            error: null,
          };
        }
        order.status = "paid";
        order.gateway_status = "captured";
        order.razorpay_payment_id = args.p_payment_id;
        if (!state.articleSubscriptions.some((s) => s.payment_id === order.id)) {
          state.articleSubscriptions.push({
            id: `sub-${state.articleSubscriptions.length + 1}`,
            user_id: order.user_id,
            payment_id: order.id,
            plan_code: order.plan_code,
            status: "active",
            starts_at: new Date().toISOString(),
            ends_at: new Date(Date.now() + 365 * 86400_000).toISOString(),
          });
        }
        return {
          data: { status: "captured", scope: "article", paymentId: order.id, userId: order.user_id },
          error: null,
        };
      }
      if (fnName === "process_razorpay_payment_failed") {
        const order = state.articlePayments.find((p) => p.razorpay_order_id === args.p_order_id);
        if (!order) return { data: { status: "ignored_unknown_order" }, error: null };
        if (order.status !== "pending") {
          return { data: { status: "skipped_non_pending" }, error: null };
        }
        order.status = "failed";
        order.failure_reason = args.p_failure_reason;
        return { data: { status: "failed_recorded", scope: "article", userId: order.user_id }, error: null };
      }
      return { data: null, error: null };
    }),
    from: (table: string) => {
      if (table === "admin_settings") {
        return {
          select: () => ({
            eq: (_c: string, key: string) => ({
              maybeSingle: async () => ({
                data:
                  key === "payment_gateway_config"
                    ? { setting_value: state.gatewayConfig }
                    : key === "account_subscription_config"
                    ? { setting_value: state.accountConfig }
                    : null,
                error: null,
              }),
            }),
            in: async () => ({
              data: [{ setting_key: "account_subscription_config", setting_value: state.accountConfig }],
              error: null,
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: (_c: string, val: string) => ({
              is: () => ({
                maybeSingle: async () => ({
                  data: val === PROFILE_ID ? state.profile : null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "user_profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: USER_ID, account_type: "individual", email: "doctor@biznexpedia.com" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "article_subscriptions") {
        const selectChain = {
          eq: () => selectChain,
          order: () => selectChain,
          limit: async () => ({ data: state.articleSubscriptions, error: null }),
        };
        return {
          select: () => selectChain,
          insert: async (row: Record<string, unknown>) => {
            if (state.articleSubscriptions.some((s) => s.payment_id === row.payment_id)) {
              return { error: { code: "23505" } };
            }
            state.articleSubscriptions.push({ id: `sub-${state.articleSubscriptions.length + 1}`, ...row });
            return { error: null };
          },
        };
      }
      if (table === "article_payments") {
        let eqFilters: Record<string, unknown> = {};
        let inStatuses: string[] | null = null;
        const chain: Record<string, unknown> = {
          eq: (col: string, val: unknown) => {
            eqFilters[col] = val;
            return chain;
          },
          in: (_col: string, vals: string[]) => {
            inStatuses = vals;
            return chain;
          },
          gte: () => chain,
          order: () => chain,
          limit: async () => ({ data: [], error: null }),
          maybeSingle: async () => {
            const found =
              state.articlePayments.find((row) =>
                Object.entries(eqFilters).every(([k, v]) => row[k] === v)
              ) ?? null;
            return { data: found, error: null };
          },
        };
        return {
          select: () => {
            eqFilters = {};
            return chain;
          },
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const created = {
                  id: `ap-${state.articlePayments.length + 1}`,
                  razorpay_signature_verified: false,
                  ...row,
                };
                state.articlePayments.push(created);
                return { data: created, error: null };
              },
            }),
          }),
          update: (upd: Record<string, unknown>) => {
            eqFilters = {};
            inStatuses = null;
            const updChain: Record<string, unknown> = {
              eq: (col: string, val: unknown) => {
                eqFilters[col] = val;
                return updChain;
              },
              in: (_col: string, vals: string[]) => {
                inStatuses = vals;
                return updChain;
              },
              select: () => ({
                maybeSingle: async () => {
                  const found = state.articlePayments.find(
                    (row) =>
                      Object.entries(eqFilters).every(([k, v]) => row[k] === v) &&
                      (!inStatuses || inStatuses.includes(String(row.status)))
                  );
                  if (!found) return { data: null, error: null };
                  Object.assign(found, upd);
                  return { data: { id: found.id }, error: null };
                },
              }),
              then: (res: (v: { error: null }) => void) => {
                const found = state.articlePayments.find((row) =>
                  Object.entries(eqFilters).every(([k, v]) => row[k] === v)
                );
                if (found) Object.assign(found, upd);
                return Promise.resolve({ error: null }).then(res);
              },
            };
            return updChain;
          },
        };
      }
      if (table === "payment_webhook_events") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        }),
        update: () => ({
          eq: async () => ({ error: null }),
        }),
      };
    },
  };

  return { state, client };
}

describe("Complete Razorpay Profile Upgrade & Dual Gateway Lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.PAYMENT_MODE = "both";
    process.env.RAZORPAY_KEY_ID = "rzp_live_valid_123";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_live_valid_123";
    process.env.RAZORPAY_KEY_SECRET = "rzp_secret_abc";
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_secret_xyz";
  });

  it("exposes Upgrade Plan CTA on Free cards in My Profiles and supports both gateways simultaneously", async () => {
    const freeHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        isAccountPremium: false,
        latestEditReq: null,
        profile: {
          id: PROFILE_ID,
          slug: "dr-ananya-sharma",
          biznex_id: "BNP-DOC-2026-001",
          display_name: "Dr. Ananya Sharma",
          tagline: "Cardiologist",
          primary_industry_or_role: "Cardiology",
          city: "Pune",
          state: "Maharashtra",
          country: "India",
          logo_url: "",
          cover_url: "",
          editorial_status: "approved",
          publication_status: "published",
          payment_status: "not_required",
          verification_status: "verified",
          subscription_status: "not_applicable",
          updated_at: "2026-12-30T00:00:00Z",
          category: { singular_name: "Doctor / Medical Professional", slug: "doctor" },
        },
      })
    );
    expect(freeHtml).toContain("Upgrade Plan");
    expect(freeHtml).toContain(`/dashboard/billing?profileId=${PROFILE_ID}`);

    const { client } = createLifecycleDb();
    const gw = await getEffectivePaymentGatewaySettings(client as never);
    expect(gw.envMode).toBe("both");
    expect(gw.manualEnabled).toBe(true);
    expect(gw.razorpayActive).toBe(true);
    expect(gw.keyMode).toBe("live");
  });

  it("validates profile ownership, verifies Razorpay signature, upgrades account & profile, and stays idempotent", async () => {
    const { state, client } = createLifecycleDb();
    mockAdminClient.mockReturnValue(client);
    mockOrdersCreate.mockResolvedValue({ id: ORDER_ID });

    // Wrong user trying to create order for USER_ID's profile -> 403
    mockCtx.mockResolvedValue({
      userId: OTHER_USER_ID,
      email: "attacker@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const wrongOwnerOrder = await accountOrderPost(
      new Request("http://localhost/api/articles/subscriptions/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: PROFILE_ID }),
      })
    );
    expect(wrongOwnerOrder.status).toBe(403);

    // Owner creates server-priced order linked to profile
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "doctor@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const orderRes = await accountOrderPost(
      new Request("http://localhost/api/articles/subscriptions/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: PROFILE_ID }),
      })
    );
    expect(orderRes.status).toBe(200);
    const orderJson = await orderRes.json();
    expect(orderJson.amountPaise).toBe(39900);
    expect(orderJson.orderId).toBe(ORDER_ID);
    expect(orderJson.profileId).toBe(PROFILE_ID);

    // Invalid signature -> 400 and NO subscription granted
    const invalidSig = await accountVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: PROFILE_ID,
          razorpay_order_id: ORDER_ID,
          razorpay_payment_id: PAYMENT_ID,
          razorpay_signature: "0".repeat(64),
        }),
      })
    );
    expect(invalidSig.status).toBe(400);
    expect(state.articleSubscriptions).toHaveLength(0);

    // Incorrect gateway amount -> 400 and NO subscription granted
    mockPaymentsFetch.mockResolvedValueOnce({
      id: PAYMENT_ID,
      order_id: ORDER_ID,
      amount: 100,
      currency: "INR",
      status: "captured",
      method: "upi",
    });
    const tamperedAmt = await accountVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: PROFILE_ID,
          razorpay_order_id: ORDER_ID,
          razorpay_payment_id: PAYMENT_ID,
          razorpay_signature: signPayment(ORDER_ID, PAYMENT_ID),
        }),
      })
    );
    expect(tamperedAmt.status).toBe(400);
    expect(state.articleSubscriptions).toHaveLength(0);

    // Valid signature + captured amount -> paid + active 365-day subscription + email confirmation
    mockPaymentsFetch.mockResolvedValue({
      id: PAYMENT_ID,
      order_id: ORDER_ID,
      amount: 39900,
      currency: "INR",
      status: "captured",
      method: "upi",
    });
    const validVerify = await accountVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: PROFILE_ID,
          razorpay_order_id: ORDER_ID,
          razorpay_payment_id: PAYMENT_ID,
          razorpay_signature: signPayment(ORDER_ID, PAYMENT_ID),
        }),
      })
    );
    expect(validVerify.status).toBe(200);
    expect(state.articlePayments[0]?.status).toBe("paid");
    expect(state.articleSubscriptions).toHaveLength(1);
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        profileId: PROFILE_ID,
        recipientEmail: "doctor@biznexpedia.com",
      })
    );

    // Profile badge helper confirms upgrade is active
    expect(isProfileEntitledToPremiumBadge({ accountIsPremiumActive: true })).toBe(true);

    // Repeated verification -> idempotent, zero duplicate subscriptions
    const repeatVerify = await accountVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: PROFILE_ID,
          razorpay_order_id: ORDER_ID,
          razorpay_payment_id: PAYMENT_ID,
          razorpay_signature: signPayment(ORDER_ID, PAYMENT_ID),
        }),
      })
    );
    expect(repeatVerify.status).toBe(200);
    expect((await repeatVerify.json()).alreadyProcessed).toBe(true);
    expect(state.articleSubscriptions).toHaveLength(1);

    // Duplicate webhook after verification -> no duplicate upgrade
    const webhookBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: PAYMENT_ID,
            order_id: ORDER_ID,
            amount: 39900,
            currency: "INR",
            method: "upi",
            status: "captured",
          },
        },
      },
    });
    const w1 = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-event-id": "evt_dup_1",
          "x-razorpay-signature": signWebhook(webhookBody),
        },
        body: webhookBody,
      })
    );
    expect(w1.status).toBe(200);
    const w2 = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-event-id": "evt_dup_1",
          "x-razorpay-signature": signWebhook(webhookBody),
        },
        body: webhookBody,
      })
    );
    expect(w2.status).toBe(200);
    expect((await w2.json()).duplicate).toBe(true);
    expect(state.articleSubscriptions).toHaveLength(1);
  });

  it("handles failed checkout, delayed capture recovery, webhook-before-verify signature sync, and expired plans", async () => {
    const { state, client } = createLifecycleDb();
    mockAdminClient.mockReturnValue(client);
    mockOrdersCreate.mockResolvedValue({ id: ORDER_ID });
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "doctor@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });

    await accountOrderPost(
      new Request("http://localhost/api/articles/subscriptions/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: PROFILE_ID }),
      })
    );

    // Failed checkout marks pending order failed WITHOUT creating any subscription
    const failRes = await paymentFailurePost(
      new Request("http://localhost/api/payments/failure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "account",
          orderId: ORDER_ID,
          paymentId: PAYMENT_ID,
          reason: "Insufficient funds",
        }),
      })
    );
    expect(failRes.status).toBe(200);
    expect(state.articlePayments[0]?.status).toBe("failed");
    expect(state.articleSubscriptions).toHaveLength(0);

    // Delayed capture webhook recovers failed -> paid cleanly and grants subscription
    const delayedCaptureBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: PAYMENT_ID,
            order_id: ORDER_ID,
            amount: 39900,
            currency: "INR",
            method: "card",
            status: "captured",
          },
        },
      },
    });
    const delayedWebhook = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-event-id": "evt_delayed_cap_1",
          "x-razorpay-signature": signWebhook(delayedCaptureBody),
        },
        body: delayedCaptureBody,
      })
    );
    expect(delayedWebhook.status).toBe(200);
    expect(state.articlePayments[0]?.status).toBe("paid");
    expect(state.articleSubscriptions).toHaveLength(1);

    // Browser /verify arriving after webhook marks razorpay_signature_verified = true idempotently
    const postWebhookVerify = await accountVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: PROFILE_ID,
          razorpay_order_id: ORDER_ID,
          razorpay_payment_id: PAYMENT_ID,
          razorpay_signature: signPayment(ORDER_ID, PAYMENT_ID),
        }),
      })
    );
    expect(postWebhookVerify.status).toBe(200);
    expect((await postWebhookVerify.json()).alreadyProcessed).toBe(true);
    expect(state.articlePayments[0]?.razorpay_signature_verified).toBe(true);

    // Expired subscription reverts entitlements cleanly back to Free
    const expiredEntitlement = computeEntitlementFromState({
      userId: USER_ID,
      accountType: "individual",
      articleSubscriptions: [
        {
          status: "expired",
          plan_code: "individual_premium_annual",
          starts_at: "2025-01-01T00:00:00Z",
          ends_at: "2026-01-01T00:00:00Z",
        },
      ],
      now: new Date("2026-12-31T00:00:00Z"),
    });
    expect(expiredEntitlement.isPremiumActive).toBe(false);
    expect(expiredEntitlement.isExpired).toBe(true);
    expect(expiredEntitlement.canDisplayPremiumContact).toBe(false);
  });
});
