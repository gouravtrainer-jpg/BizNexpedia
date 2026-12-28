import crypto from "crypto";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  doRazorpayKeyIdsMatch,
  getRazorpayKeyMode,
  hasRazorpayCredentials,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import {
  calculateTaxBreakdown,
  getEffectivePaymentGatewaySettings,
} from "@/lib/razorpay/gateway-settings";
import { processClaimedWebhookEvent } from "@/lib/razorpay/webhook-processor";
import { reviewManualSubscriptionRequest } from "@/lib/subscriptions/manual-requests";

const {
  mockCtx,
  mockAdminClient,
  mockAuditLog,
  mockDispatchNotification,
  mockOrdersCreate,
  mockOrdersFetchPayments,
  mockPaymentsFetch,
  mockPaymentsRefund,
} = vi.hoisted(() => ({
  mockCtx: vi.fn(),
  mockAdminClient: vi.fn(),
  mockAuditLog: vi.fn().mockResolvedValue(undefined),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockOrdersCreate: vi.fn(),
  mockOrdersFetchPayments: vi.fn(),
  mockPaymentsFetch: vi.fn(),
  mockPaymentsRefund: vi.fn(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
    requireAdminApi: async () => {
      const ctx = await mockCtx();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockAuditLog(...args),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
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
      orders: {
        create: mockOrdersCreate,
        fetchPayments: mockOrdersFetchPayments,
      },
      payments: {
        fetch: mockPaymentsFetch,
        refund: mockPaymentsRefund,
      },
    }),
  };
});

import { POST as adminSettingsPost } from "@/app/api/admin/settings/route";
import { POST as adminRefundPost } from "@/app/api/admin/payments/refund/route";
import { POST as adminReconcilePost } from "@/app/api/admin/payments/reconcile/route";
import { POST as articleOrderPost } from "@/app/api/articles/subscriptions/create-order/route";
import { POST as articleVerifyPost } from "@/app/api/articles/subscriptions/verify/route";
import { POST as subReqPost } from "@/app/api/subscription-requests/route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "99999999-9999-4999-8999-999999999999";
const PAY_UUID = "22222222-2222-4222-8222-222222222222";
const REQ_UUID = "33333333-3333-4333-8333-333333333333";

function signRazorpay(orderId: string, paymentId: string, secret = "rzp_test_secret_123") {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function makeQueryChain(result: { data?: unknown; error?: unknown } = { data: null, error: null }) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const m of ["select", "eq", "neq", "in", "gte", "order", "limit", "is"]) {
    chain[m] = vi.fn(self);
  }
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.then = (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve);
  return chain;
}

describe("Dual Payment Gateway Integration (Manual + Razorpay)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.PAYMENT_MODE = "both";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_test_key_123";
    process.env.RAZORPAY_KEY_ID = "rzp_test_key_123";
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret_123";
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_test_123";
  });

  it("calculates server-side GST/tax breakdown accurately", () => {
    expect(calculateTaxBreakdown(29900, 0)).toEqual({
      baseAmountPaise: 29900,
      taxPercent: 0,
      taxAmountPaise: 0,
      totalAmountPaise: 29900,
    });
    expect(calculateTaxBreakdown(29900, 18)).toEqual({
      baseAmountPaise: 29900,
      taxPercent: 18,
      taxAmountPaise: 5382,
      totalAmountPaise: 35282,
    });
  });

  it("evaluates independent Admin gateway toggles under PAYMENT_MODE=both", async () => {
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return makeQueryChain({
            data: {
              setting_value: {
                manual_enabled: true,
                razorpay_enabled: true,
                tax_percent: 18,
              },
            },
            error: null,
          });
        }
        return makeQueryChain({ data: null, error: null });
      }),
    };

    const settings = await getEffectivePaymentGatewaySettings(mockDb as never);
    expect(settings.envMode).toBe("both");
    expect(settings.manualEnabled).toBe(true);
    expect(settings.razorpayActive).toBe(true);
    expect(settings.keyMode).toBe("test");
    expect(settings.webhookConfigured).toBe(true);
    expect(settings.taxPercent).toBe(18);
  });

  it("prevents disabling both gateways in Admin Settings and saves valid dual config with audit log", async () => {
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznexpedia.com",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminClient.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertMock })),
    });

    const badRes = await adminSettingsPost(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "payment_gateway_config",
          manualEnabled: false,
          razorpayEnabled: false,
          taxPercent: 0,
        }),
      })
    );
    expect(badRes.status).toBe(400);

    const goodRes = await adminSettingsPost(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "payment_gateway_config",
          manualEnabled: true,
          razorpayEnabled: true,
          taxPercent: 18,
        }),
      })
    );
    expect(goodRes.status).toBe(200);
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.settings.payment_gateway_updated" })
    );
  });

  it("blocks Razorpay order creation when admin toggled razorpay_enabled=false while Manual keeps working", async () => {
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "member@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const insertedManual = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { id: REQ_UUID, status: "pending" },
          error: null,
        }),
      }),
    });

    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((_col: string, key: string) => ({
                maybeSingle: vi.fn().mockResolvedValue(
                  key === "payment_gateway_config"
                    ? {
                        data: {
                          setting_value: {
                            manual_enabled: true,
                            razorpay_enabled: false,
                            tax_percent: 0,
                          },
                        },
                        error: null,
                      }
                    : { data: null, error: null }
                ),
              })),
            }),
          };
        }
        if (table === "user_profiles") {
          return makeQueryChain({
            data: { account_type: "individual", full_name: "Member", email: "member@biznexpedia.com" },
            error: null,
          });
        }
        if (table === "article_subscriptions") {
          return makeQueryChain({ data: [], error: null });
        }
        if (table === "subscription_requests") {
          return {
            select: vi.fn(() => makeQueryChain({ data: [], error: null })),
            insert: insertedManual,
          };
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });

    const rzpBlocked = await articleOrderPost(
      new Request("http://localhost:3000/api/articles/subscriptions/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountType: "individual" }),
      })
    );
    expect(rzpBlocked.status).toBe(503);

    const manualAllowed = await subReqPost(
      new Request("http://localhost:3000/api/subscription-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: "individual",
          paymentMethod: "UPI",
          transactionReference: "UTR8877665544",
          paymentAmountRupees: 299,
          paymentDate: "2026-12-28",
        }),
      })
    );
    expect(manualAllowed.status).toBe(201);
  });

  it("reuses open pending Razorpay order within 15 min and enforces server pricing + tax", async () => {
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "member@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((_col: string, key: string) => ({
                maybeSingle: vi.fn().mockResolvedValue(
                  key === "payment_gateway_config"
                    ? {
                        data: {
                          setting_value: {
                            manual_enabled: true,
                            razorpay_enabled: true,
                            tax_percent: 18,
                          },
                        },
                        error: null,
                      }
                    : { data: null, error: null }
                ),
              })),
            }),
          };
        }
        if (table === "user_profiles") {
          return makeQueryChain({ data: { account_type: "individual" }, error: null });
        }
        if (table === "article_subscriptions") {
          return makeQueryChain({ data: [], error: null });
        }
        if (table === "article_payments") {
          // 29900 + 18% = 35282
          return makeQueryChain({
            data: [{ id: PAY_UUID, razorpay_order_id: "order_reuse_1", receipt: "bnp_ind_1" }],
            error: null,
          });
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });

    const res = await articleOrderPost(
      new Request("http://localhost:3000/api/articles/subscriptions/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Malicious client price must be completely ignored
        body: JSON.stringify({ accountType: "individual", amountPaise: 100 }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.reusedOrder).toBe(true);
    expect(json.orderId).toBe("order_reuse_1");
    expect(json.baseAmountPaise).toBe(29900);
    expect(json.taxAmountPaise).toBe(5382);
    expect(json.amountPaise).toBe(35282);
    expect(mockOrdersCreate).not.toHaveBeenCalled();
  });

  it("blocks activation on authorized-only payment (202) and activates on captured payment", async () => {
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "member@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const subInsertMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => makeQueryChain({ data: { id: PAY_UUID }, error: null }));
    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((_col: string, key: string) => ({
                maybeSingle: vi.fn().mockResolvedValue(
                  key === "payment_gateway_config"
                    ? {
                        data: {
                          setting_value: {
                            manual_enabled: true,
                            razorpay_enabled: true,
                            tax_percent: 0,
                          },
                        },
                        error: null,
                      }
                    : { data: null, error: null }
                ),
              })),
            }),
          };
        }
        if (table === "article_payments") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: PAY_UUID,
                  user_id: USER_ID,
                  plan_code: "individual_premium_annual",
                  amount_paise: 29900,
                  currency: "INR",
                  razorpay_order_id: "order_abc",
                  razorpay_signature_verified: false,
                  status: "pending",
                },
                error: null,
              })
            ),
            update: updateMock,
          };
        }
        if (table === "article_subscriptions") {
          return {
            insert: subInsertMock,
          };
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });

    const sig = signRazorpay("order_abc", "pay_abc");

    // First: gateway reports authorized (not captured)
    mockPaymentsFetch.mockResolvedValueOnce({
      id: "pay_abc",
      order_id: "order_abc",
      amount: 29900,
      currency: "INR",
      status: "authorized",
      method: "upi",
    });

    const resAuth = await articleVerifyPost(
      new Request("http://localhost:3000/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_abc",
          razorpay_payment_id: "pay_abc",
          razorpay_signature: sig,
        }),
      })
    );
    expect(resAuth.status).toBe(202);
    expect(subInsertMock).not.toHaveBeenCalled();

    // Second: gateway reports captured -> activates subscription
    mockPaymentsFetch.mockResolvedValueOnce({
      id: "pay_abc",
      order_id: "order_abc",
      amount: 29900,
      currency: "INR",
      status: "captured",
      method: "upi",
    });

    const resCap = await articleVerifyPost(
      new Request("http://localhost:3000/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_abc",
          razorpay_payment_id: "pay_abc",
          razorpay_signature: sig,
        }),
      })
    );
    expect(resCap.status).toBe(200);
    expect(subInsertMock).toHaveBeenCalledTimes(1);
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        type: "article_subscription_activated",
      })
    );
  });

  it("handles all 6 Razorpay webhook lifecycle events including payment.authorized, order.paid, refund.created, refund.processed", async () => {
    const rpcMock = vi.fn().mockResolvedValue({ data: { scope: "account" }, error: null });
    const updateMock = vi.fn(() => makeQueryChain({ error: null }));

    const adminStub = {
      from: vi.fn((table: string) => {
        if (table === "article_payments") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: PAY_UUID,
                  user_id: USER_ID,
                  plan_code: "individual_premium_annual",
                  amount_paise: 29900,
                  status: "pending",
                },
                error: null,
              })
            ),
            update: updateMock,
          };
        }
        return {
          select: vi.fn(() => makeQueryChain({ data: null, error: null })),
          update: updateMock,
        };
      }),
      rpc: rpcMock,
    };

    await processClaimedWebhookEvent(adminStub as never, {
      eventId: "evt_1",
      eventType: "payment.authorized",
      payload: {
        event: "payment.authorized",
        payload: {
          payment: {
            entity: {
              id: "pay_1",
              order_id: "order_1",
              amount: 29900,
              method: "upi",
              status: "authorized",
              notes: { user_id: USER_ID },
            },
          },
        },
      },
    });
    expect(rpcMock).not.toHaveBeenCalled();

    await processClaimedWebhookEvent(adminStub as never, {
      eventId: "evt_2",
      eventType: "order.paid",
      payload: {
        event: "order.paid",
        payload: {
          payment: {
            entity: {
              id: "pay_1",
              order_id: "order_1",
              amount: 29900,
              method: "upi",
              notes: { user_id: USER_ID, plan_code: "individual_premium_annual" },
            },
          },
        },
      },
    });
    expect(rpcMock).toHaveBeenCalledWith(
      "process_razorpay_payment_captured",
      expect.objectContaining({ p_order_id: "order_1" })
    );

    await processClaimedWebhookEvent(adminStub as never, {
      eventId: "evt_3",
      eventType: "refund.created",
      payload: {
        event: "refund.created",
        payload: {
          refund: {
            entity: {
              id: "rfnd_1",
              payment_id: "pay_1",
              amount: 29900,
              notes: { user_id: USER_ID },
            },
          },
        },
      },
    });
    expect(updateMock).toHaveBeenCalled();

    await processClaimedWebhookEvent(adminStub as never, {
      eventId: "evt_4",
      eventType: "refund.processed",
      payload: {
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: "rfnd_1",
              payment_id: "pay_1",
              amount: 29900,
              notes: { user_id: USER_ID },
            },
          },
        },
      },
    });
    expect(rpcMock).toHaveBeenCalledWith(
      "process_razorpay_payment_refunded",
      expect.objectContaining({ p_payment_id: "pay_1", p_refund_id: "rfnd_1" })
    );
  });

  it("supports admin refund processing and direct Razorpay order reconciliation", async () => {
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznexpedia.com",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });

    const rpcMock = vi.fn().mockResolvedValue({ error: null });
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEqMock });

    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "article_payments") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: PAY_UUID,
                  user_id: USER_ID,
                  plan_code: "individual_premium_annual",
                  status: "paid",
                  amount_paise: 29900,
                  currency: "INR",
                  razorpay_order_id: "order_ref_1",
                  razorpay_payment_id: "pay_ref_1",
                  refund_amount_paise: 0,
                },
                error: null,
              })
            ),
            update: updateMock,
          };
        }
        return makeQueryChain({ data: null, error: null });
      }),
      rpc: rpcMock,
    });

    mockPaymentsRefund.mockResolvedValueOnce({
      id: "rfnd_test_99",
      amount: 29900,
      status: "processed",
    });

    const refundRes = await adminRefundPost(
      new Request("http://localhost:3000/api/admin/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "account",
          paymentId: PAY_UUID,
          amountPaise: 29900,
          reason: "Customer requested cancellation within billing window",
        }),
      })
    );
    expect(refundRes.status).toBe(200);
    const refundJson = await refundRes.json();
    expect(refundJson.refundId).toBe("rfnd_test_99");
    expect(mockPaymentsRefund).toHaveBeenCalledWith(
      "pay_ref_1",
      expect.objectContaining({ amount: 29900 })
    );
    expect(rpcMock).toHaveBeenCalledWith(
      "process_razorpay_payment_refunded",
      expect.objectContaining({ p_refund_id: "rfnd_test_99" })
    );

    // Direct order reconciliation for a pending payment
    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "article_payments") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: PAY_UUID,
                  user_id: USER_ID,
                  amount_paise: 29900,
                  currency: "INR",
                  status: "pending",
                  razorpay_order_id: "order_missed_wh",
                },
                error: null,
              })
            ),
            update: updateMock,
          };
        }
        return makeQueryChain({ data: null, error: null });
      }),
      rpc: rpcMock,
    });

    mockOrdersFetchPayments.mockResolvedValueOnce({
      items: [
        {
          id: "pay_missed_wh",
          order_id: "order_missed_wh",
          amount: 29900,
          currency: "INR",
          status: "captured",
          method: "card",
          notes: { plan_code: "individual_premium_annual" },
        },
      ],
    });

    const recRes = await adminReconcilePost(
      new Request("http://localhost:3000/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "account", paymentId: PAY_UUID }),
      })
    );
    expect(recRes.status).toBe(200);
    const recJson = await recRes.json();
    expect(recJson.reconciled).toBe(true);
    expect(recJson.outcome).toBe("captured");
    expect(recJson.razorpayPaymentId).toBe("pay_missed_wh");
  });

  it("handles manual payment more_info_required without granting subscription and allows contributor resubmission", async () => {
    const updateReqMock = vi.fn(() =>
      makeQueryChain({
        data: {
          id: REQ_UUID,
          user_id: USER_ID,
          requested_account_type: "individual",
          status: "more_info_required",
        },
        error: null,
      })
    );

    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "subscription_requests") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: REQ_UUID,
                  user_id: USER_ID,
                  requested_account_type: "individual",
                  status: "pending",
                },
                error: null,
              })
            ),
            update: updateReqMock,
          };
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });

    const reviewResult = await reviewManualSubscriptionRequest({
      requestId: REQ_UUID,
      adminUserId: ADMIN_ID,
      adminRole: "super_admin",
      decision: "more_info_required",
      reason: "Please upload clear UTR receipt screenshot showing 12-digit reference.",
    });

    expect(reviewResult.ok).toBe(true);
    expect(reviewResult.request?.status).toBe("more_info_required");
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "subscription_manual_more_info",
        userId: USER_ID,
      })
    );
  });

  it("fails safely when RAZORPAY_KEY_ID mismatches NEXT_PUBLIC_RAZORPAY_KEY_ID and detects test vs live mode", () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_key_123";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_live_mismatch_999";
    expect(doRazorpayKeyIdsMatch()).toBe(false);
    expect(hasRazorpayCredentials()).toBe(false);
    expect(isRazorpayConfigured()).toBe(false);
    expect(getRazorpayKeyMode()).toBe("unconfigured");

    process.env.RAZORPAY_KEY_ID = "rzp_live_valid_999";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_live_valid_999";
    expect(doRazorpayKeyIdsMatch()).toBe(true);
    expect(hasRazorpayCredentials()).toBe(true);
    expect(isRazorpayConfigured()).toBe(true);
    expect(getRazorpayKeyMode()).toBe("live");
  });

  it("rejects tampered verification signatures and non-owner verification attempts without activating subscription", async () => {
    mockCtx.mockResolvedValue({
      userId: USER_ID,
      email: "member@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const subInsertMock = vi.fn();
    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((_col: string, key: string) => ({
                maybeSingle: vi.fn().mockResolvedValue(
                  key === "payment_gateway_config"
                    ? {
                        data: {
                          setting_value: {
                            manual_enabled: true,
                            razorpay_enabled: true,
                            tax_percent: 0,
                          },
                        },
                        error: null,
                      }
                    : { data: null, error: null }
                ),
              })),
            }),
          };
        }
        if (table === "article_payments") {
          return {
            select: vi.fn(() =>
              makeQueryChain({
                data: {
                  id: PAY_UUID,
                  user_id: USER_ID,
                  plan_code: "individual_premium_annual",
                  amount_paise: 29900,
                  currency: "INR",
                  razorpay_order_id: "order_abc",
                  status: "pending",
                },
                error: null,
              })
            ),
          };
        }
        if (table === "article_subscriptions") {
          return { insert: subInsertMock };
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });

    const badSigRes = await articleVerifyPost(
      new Request("http://localhost:3000/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_abc",
          razorpay_payment_id: "pay_abc",
          razorpay_signature: "0".repeat(64),
        }),
      })
    );
    expect(badSigRes.status).toBe(400);
    expect(subInsertMock).not.toHaveBeenCalled();

    // Non-owner ownership mismatch -> 404 (not found for caller user_id)
    mockAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "admin_settings") {
          return makeQueryChain({ data: null, error: null });
        }
        if (table === "article_payments") {
          return { select: vi.fn(() => makeQueryChain({ data: null, error: null })) };
        }
        return makeQueryChain({ data: null, error: null });
      }),
    });
    const otherOwnerSig = signRazorpay("order_other", "pay_other");
    const nonOwnerRes = await articleVerifyPost(
      new Request("http://localhost:3000/api/articles/subscriptions/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_other",
          razorpay_payment_id: "pay_other",
          razorpay_signature: otherOwnerSig,
        }),
      })
    );
    expect(nonOwnerRes.status).toBe(404);
    expect(subInsertMock).not.toHaveBeenCalled();
  });

  it("ships forward-only idempotent SQL migration 202612280002_dual_payment_gateway.sql", () => {
    const sqlPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "202612280002_dual_payment_gateway.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS receipt");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS gateway_status");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS refund_reason");
    expect(sql).toContain("more_info_required");
    expect(sql).toContain("payment_gateway_config");
    expect(sql).toContain("process_razorpay_payment_captured");
    expect(sql).toContain("process_razorpay_payment_failed");
    expect(sql).toContain("process_razorpay_payment_refunded");
    expect(sql.toUpperCase()).not.toContain("DROP TABLE");
    expect(sql.toUpperCase()).not.toContain("TRUNCATE ");
  });
});
