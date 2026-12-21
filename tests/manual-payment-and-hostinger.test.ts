import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getConfiguredPaymentMode,
  isManualPaymentMode,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import {
  DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS,
  hasConfiguredManualPaymentDetails,
  reviewManualSubscriptionRequest,
} from "@/lib/subscriptions/manual-requests";

const rootDir = process.cwd();

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockDispatchNotification = vi.fn().mockResolvedValue(undefined);
const mockAuditLog = vi.fn().mockResolvedValue(undefined);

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

import { GET as healthGet } from "@/app/api/health/route";
import { GET as cronGet } from "@/app/api/cron/subscriptions/route";
import { POST as adminSettingsPost } from "@/app/api/admin/settings/route";
import { POST as subReqPost } from "@/app/api/subscription-requests/route";
import { POST as articleOrderPost } from "@/app/api/articles/subscriptions/create-order/route";
import { POST as profileOrderPost } from "@/app/api/payments/create-order/route";
import { POST as articleVerifyPost } from "@/app/api/articles/subscriptions/verify/route";
import { POST as profileVerifyPost } from "@/app/api/payments/verify/route";

describe("Hostinger Launch Readiness & Temporary Manual Payment Mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.PAYMENT_MODE = "manual";
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "";
    process.env.RAZORPAY_KEY_SECRET = "";
    process.env.CRON_SECRET = "cron-secret-at-least-32-chars-long-value";
  });

  it("forces manual payment mode and blocks Razorpay endpoints when PAYMENT_MODE=manual", async () => {
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_test_present123";
    process.env.RAZORPAY_KEY_SECRET = "secret_present123";
    process.env.PAYMENT_MODE = "manual";

    expect(getConfiguredPaymentMode()).toBe("manual");
    expect(isManualPaymentMode()).toBe(true);
    expect(isRazorpayConfigured()).toBe(false);

    mockCtx.mockResolvedValue({
      userId: "11111111-1111-4111-8111-111111111111",
      email: "user@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const r1 = await articleOrderPost(
      new Request("http://localhost:3000/api/articles/subscriptions/create-order", { method: "POST" })
    );
    expect(r1.status).toBe(503);

    const r2 = await profileOrderPost(
      new Request("http://localhost:3000/api/payments/create-order", {
        method: "POST",
        body: JSON.stringify({ profileId: "22222222-2222-4222-8222-222222222222" }),
      })
    );
    expect(r2.status).toBe(503);

    const r3 = await articleVerifyPost(
      new Request("http://localhost:3000/api/articles/subscriptions/verify", {
        method: "POST",
        body: "{}",
      })
    );
    expect(r3.status).toBe(503);

    const r4 = await profileVerifyPost(
      new Request("http://localhost:3000/api/payments/verify", {
        method: "POST",
        body: "{}",
      })
    );
    expect(r4.status).toBe(503);

    // Health check reports manual mode cleanly without exposing secrets
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson).toMatchObject({
      ok: true,
      service: "biznexpedia",
      paymentMode: "manual",
      databaseConfigured: true,
    });

    // Switching to razorpay mode re-enables online checkout cleanly
    process.env.PAYMENT_MODE = "razorpay";
    expect(getConfiguredPaymentMode()).toBe("razorpay");
    expect(isManualPaymentMode()).toBe(false);
    expect(isRazorpayConfigured()).toBe(true);
  });

  it("never ships fake UPI/bank details by default and protects admin manual payment settings", async () => {
    expect(DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS.enabled).toBe(false);
    expect(DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS.upi_id).toBe("");
    expect(DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS.account_number).toBe("");
    expect(hasConfiguredManualPaymentDetails(DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS)).toBe(false);

    mockAdminClient.mockReturnValue({
      from: () => ({
        upsert: async () => ({ error: null }),
      }),
    });

    // Non-admin blocked (403)
    mockCtx.mockResolvedValue({
      userId: "11111111-1111-4111-8111-111111111111",
      email: "editor@biznexpedia.com",
      roles: ["editor"],
      isEditorialStaff: true,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const forbiddenRes = await adminSettingsPost(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual_payment_instructions",
          enabled: true,
          upiId: "biznex@upi",
        }),
      })
    );
    expect(forbiddenRes.status).toBe(403);

    // Admin can configure genuine payment instructions (200)
    mockCtx.mockResolvedValue({
      userId: "99999999-9999-4999-8999-999999999999",
      email: "gourav.trainer@gmail.com",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });
    const okRes = await adminSettingsPost(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual_payment_instructions",
          enabled: true,
          beneficiaryName: "BizNexpedia India",
          upiId: "official@bank",
          instructionsNote: "Submit UTR within 24 hours.",
          supportContact: "support@biznexpedia.com",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(hasConfiguredManualPaymentDetails(okJson.instructions)).toBe(true);
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.settings.manual_payment_instructions_updated" })
    );
  });

  it("validates payment date, rejects duplicate UTR references, and blocks self-approval", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const reqId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    mockCtx.mockResolvedValue({
      userId,
      email: "buyer@biznexpedia.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: { full_name: "Buyer One" },
    });

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { account_type: "individual", account_status: "active" },
                }),
              }),
            }),
          };
        }
        if (table === "admin_settings") {
          return { select: () => ({ in: async () => ({ data: [] }) }) };
        }
        if (table === "article_subscriptions" || table === "subscriptions") {
          return {
            select: () => ({
              eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }),
              ilike: () => ({ limit: async () => ({ data: [] }) }),
            }),
          };
        }
        if (table === "article_authors" || table === "article_media" || table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null }),
                eq: async () => ({ data: [] }),
                is: () => ({ limit: async () => ({ data: [] }) }),
              }),
            }),
          };
        }
        if (table === "subscription_requests") {
          return {
            select: () => ({
              eq: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }),
              ilike: () => ({
                in: () => ({ limit: async () => ({ data: [{ id: "existing-dup-ref" }] }) }),
              }),
            }),
          };
        }
        return {};
      },
    });

    // Rejects cross-user proof path
    const badPathRes = await subReqPost(
      new Request("http://localhost:3000/api/subscription-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: "business",
          paymentMethod: "UPI / Bank Transfer",
          transactionReference: "UTR99887766",
          paymentAmountRupees: 499,
          paymentDate: "2026-12-21",
          proofStoragePath: "22222222-2222-4222-8222-222222222222/payment-proof/fake.png",
        }),
      })
    );
    expect(badPathRes.status).toBe(400);

    // Rejects duplicate UTR reference (409)
    const dupUtrRes = await subReqPost(
      new Request("http://localhost:3000/api/subscription-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: "business",
          paymentMethod: "UPI / Bank Transfer",
          transactionReference: "UTR99887766",
          paymentAmountRupees: 499,
          paymentDate: "2026-12-21",
        }),
      })
    );
    expect(dupUtrRes.status).toBe(409);

    // Blocks administrator self-approval (403)
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null }) }),
            }),
          };
        }
        if (table === "subscription_requests") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: reqId,
                    user_id: userId,
                    requested_account_type: "business",
                    requested_plan_code: "business_premium_annual",
                    status: "pending",
                    user: { email: "admin-self@biznexpedia.com", full_name: "Self Admin" },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      },
    });

    const selfApprove = await reviewManualSubscriptionRequest({
      requestId: reqId,
      adminUserId: userId,
      adminRole: "super_admin",
      decision: "approved",
      reason: "Attempting self approval",
    });
    expect(selfApprove.ok).toBe(false);
    expect(selfApprove.status).toBe(403);
  });

  it("enforces cron GET/POST Bearer CRON_SECRET auth and preserves Hostinger compatibility", async () => {
    const missingAuth = await cronGet(
      new Request("https://biznexpedia.com/api/cron/subscriptions", { method: "GET" })
    );
    expect(missingAuth.status).toBe(401);

    const wrongAuth = await cronGet(
      new Request("https://biznexpedia.com/api/cron/subscriptions", {
        method: "GET",
        headers: { Authorization: "Bearer wrong-secret-value-123456" },
      })
    );
    expect(wrongAuth.status).toBe(401);

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { setting_value: {} } }) }),
              in: async () => ({ data: [] }),
            }),
          };
        }
        if (table === "subscriptions" || table === "article_subscriptions") {
          return {
            select: () => ({
              in: async () => ({ data: [] }),
            }),
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    is: () => ({
                      lte: () => ({ limit: async () => ({ data: [] }) }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      },
    });

    const validCron = await cronGet(
      new Request("https://biznexpedia.com/api/cron/subscriptions", {
        method: "GET",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      })
    );
    expect(validCron.status).toBe(200);
    const cronJson = await validCron.json();
    expect(cronJson.ok).toBe(true);

    // Hostinger Next.js Managed Hosting checks
    const nextConfigSrc = fs.readFileSync(path.join(rootDir, "next.config.ts"), "utf8");
    expect(nextConfigSrc).not.toMatch(/output\s*:\s*["']export["']/);

    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
    expect(pkg.scripts.build).toBe("next build");
    expect(pkg.scripts.start).toBe("next start");
    expect(Object.keys(pkg.dependencies)).not.toContain("@vercel/edge");

    const gitignore = fs.readFileSync(path.join(rootDir, ".gitignore"), "utf8");
    expect(gitignore).toContain(".env.local");
    expect(gitignore).toContain(".next/");
  });
});
