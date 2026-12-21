import crypto from "crypto";
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rootDir = process.cwd();
const sql0001 = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612170001_initial_schema.sql"),
  "utf8"
);
const sql0002 = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612170002_rls_and_storage.sql"),
  "utf8"
);
const sql0003 = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612170003_postgres_optimizations.sql"),
  "utf8"
);
const sql20261219 = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612190001_staging_security_remediation.sql"),
  "utf8"
);

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
    requireAuthenticatedUser: async () => {
      const ctx = await mockCtx();
      if (!ctx) {
        mockRedirect("/auth/login");
      }
      return ctx;
    },
    requireAdminUser: async () => {
      const ctx = await mockCtx();
      if (!ctx) {
        mockRedirect("/auth/login");
      }
      if (!ctx.isEditorialStaff) {
        mockRedirect("/dashboard?error=unauthorized");
      }
      if (!ctx.isAdmin) {
        mockRedirect("/admin?error=admin_required");
      }
      return ctx;
    },
    requireSuperAdminUser: async () => {
      const ctx = await mockCtx();
      if (!ctx) {
        mockRedirect("/auth/login");
      }
      if (!ctx.isEditorialStaff) {
        mockRedirect("/dashboard?error=unauthorized");
      }
      if (!ctx.isSuperAdmin) {
        mockRedirect("/admin?error=super_admin_required");
      }
      return ctx;
    },
    requireAdminApi: async () => {
      const ctx = await mockCtx();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
    requireStaffApi: async () => {
      const ctx = await mockCtx();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isEditorialStaff) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/razorpay/client", () => ({
  isRazorpayConfigured: () => true,
  verifyRazorpayWebhookSignature: ({ rawBody, signature }: { rawBody: string; signature: string }) => {
    const expected = crypto
      .createHmac("sha256", "test_wh_secret")
      .update(rawBody)
      .digest("hex");
    return signature === expected;
  },
}));

import { checkRateLimit, clearRateLimitFallbackForTests } from "@/lib/security/rate-limit";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as forgotPost } from "@/app/api/auth/forgot-password/route";
import { POST as verificationPost } from "@/app/api/verification/route";
import { GET as docUrlGet } from "@/app/api/admin/verification/document-url/route";
import { POST as rolesPost } from "@/app/api/admin/roles/route";
import { POST as reconcilePost } from "@/app/api/admin/payments/reconcile/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { POST as profilesPost } from "@/app/api/profiles/route";
import { POST as uploadPost } from "@/app/api/upload/route";
import { POST as adminActionPost } from "@/app/api/admin/profiles/[id]/action/route";
import { POST as adminArticlesPost } from "@/app/api/admin/articles/route";
import { POST as adminTaxonomyPost } from "@/app/api/admin/articles/taxonomy/route";
import AdminAuditLogsPage from "@/app/(admin)/admin/audit-logs/page";
import AdminPaymentsPage from "@/app/(admin)/admin/payments/page";
import AdminVerificationPage from "@/app/(admin)/admin/verification/page";
import AdminRolesPage from "@/app/(admin)/admin/roles/page";
import AdminUsersPage from "@/app/(admin)/admin/users/page";
import AdminAnalyticsPage from "@/app/(admin)/admin/analytics/page";
import AdminSettingsPage from "@/app/(admin)/admin/settings/page";
import AdminSubscriptionsPage from "@/app/(admin)/admin/subscriptions/page";
import AdminNotificationsPage from "@/app/(admin)/admin/notifications/page";

describe("Staging Security Remediation — F-01 through F-05 Verification", () => {
  const user1 = "11111111-1111-4111-8111-111111111111";
  const user2 = "22222222-2222-4222-8222-222222222222";
  const editorUser = "33333333-3333-4333-8333-333333333333";
  const adminUser = "44444444-4444-4444-8444-444444444444";
  const profile1 = "550e8400-e29b-41d4-a716-446655440001";
  const profile2 = "550e8400-e29b-41d4-a716-446655440002";

  beforeEach(() => {
    vi.clearAllMocks();
    clearRateLimitFallbackForTests();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://staging.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-staging-key";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("F-01: blocks editor roles server-side across sensitive admin SSR pages and admin-only APIs", async () => {
    mockCtx.mockResolvedValue({
      userId: editorUser,
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });

    // If any of these pages tried to initialize createAdminClient() before checking roles, fail loudly
    mockAdminClient.mockImplementation(() => {
      throw new Error("Admin client should never execute for unauthorized editor SSR requests");
    });

    const restrictedPages = [
      AdminAuditLogsPage,
      AdminPaymentsPage,
      AdminVerificationPage,
      AdminRolesPage,
      AdminUsersPage,
      AdminAnalyticsPage,
      AdminSettingsPage,
      AdminSubscriptionsPage,
      AdminNotificationsPage,
    ];

    for (const PageComponent of restrictedPages) {
      await expect(
        (PageComponent as (props: { searchParams?: Promise<Record<string, string>> }) => Promise<unknown>)({
          searchParams: Promise.resolve({}),
        })
      ).rejects.toThrow("NEXT_REDIRECT:/admin?error=admin_required");
    }

    // Verify AdminDashboardPage skips sensitive payments/user_profiles/verification_requests queries for editors
    const adminDashboardSrc = fs.readFileSync(
      path.join(rootDir, "src/app/(admin)/admin/page.tsx"),
      "utf8"
    );
    expect(adminDashboardSrc).toContain("ctx.isAdmin\n      ? admin.from(\"payments\")");
    expect(adminDashboardSrc).toContain("ctx.isAdmin\n      ? admin.from(\"user_profiles\")");

    // Verify editor cannot call admin/super_admin APIs
    const rolesRes = await rolesPost(
      new Request("http://localhost/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: editorUser, role: "admin", action: "grant" }),
      })
    );
    expect(rolesRes.status).toBe(403);

    const reconcileRes = await reconcilePost(
      new Request("http://localhost/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: "evt_failed_1" }),
      })
    );
    expect(reconcileRes.status).toBe(403);

    const docUrlRes = await docUrlGet(
      new Request(
        `http://localhost/api/admin/verification/document-url?path=${user1}/${profile1}/verification/doc.pdf`
      )
    );
    expect(docUrlRes.status).toBe(403);
  });

  it("F-03: repairs verification_documents INSERT policy forward-only without modifying already-applied migrations", () => {
    // Previously applied migrations remain completely untouched in history
    expect(sql0001).toContain("CREATE TABLE IF NOT EXISTS public.verification_documents");
    expect(sql0002).toContain('CREATE POLICY "Users insert own verification docs"');
    expect(sql0003).toContain("CREATE OR REPLACE FUNCTION public.submit_profile");

    // Forward migration drops and recreates with explicit qualification on public.verification_documents.profile_id
    expect(sql20261219).toContain(
      'DROP POLICY IF EXISTS "Users insert own verification docs" ON public.verification_documents;'
    );
    expect(sql20261219).toContain("vr.profile_id = public.verification_documents.profile_id");
    expect(sql20261219).toContain(
      "vr.id = public.verification_documents.verification_request_id"
    );
    expect(sql20261219).toContain("vr.user_id = (SELECT auth.uid())");
    const executableSql = sql20261219.replace(/--.*$/gm, "");
    expect(executableSql).not.toMatch(/vr\.profile_id\s*=\s*vr\.profile_id/i);
  });

  it("F-03: rejects cross-user verification document registration and path manipulation in /api/verification", async () => {
    mockCtx.mockResolvedValue({
      userId: user2,
      email: "attacker@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      }),
    });

    // Cross-user path prefix targeting user1's directory
    const crossUserRes = await verificationPost(
      new Request("http://localhost/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: profile1,
          applicantStatement: "Legitimate verification statement of sufficient length.",
          documents: [
            {
              documentType: "gst_certificate",
              storageBucket: "verification-documents",
              storagePath: `${user1}/${profile1}/verification/secret.pdf`,
              fileName: "secret.pdf",
              mimeType: "application/pdf",
              fileSizeBytes: 2048,
            },
          ],
        }),
      })
    );
    expect(crossUserRes.status).toBe(400);

    // Path targeting user2 prefix, but profile2 does NOT belong to user2 in DB -> 403
    const notOwnerRes = await verificationPost(
      new Request("http://localhost/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: profile2,
          applicantStatement: "Legitimate verification statement of sufficient length.",
          documents: [
            {
              documentType: "gst_certificate",
              storageBucket: "verification-documents",
              storagePath: `${user2}/${profile2}/verification/gst.pdf`,
              fileName: "gst.pdf",
              mimeType: "application/pdf",
              fileSizeBytes: 2048,
            },
          ],
        }),
      })
    );
    expect(notOwnerRes.status).toBe(403);
  });

  it("F-04: handles failed webhook recording, retry reclamation, duplicate skipping, and admin reconciliation", async () => {
    const body = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_retry_1",
            order_id: "order_retry_1",
            amount: 199900,
            currency: "INR",
            method: "upi",
          },
        },
      },
    });
    const sig = crypto.createHmac("sha256", "test_wh_secret").update(body).digest("hex");

    // In-memory simulation of payment_webhook_events state machine
    interface MockWebhookRow {
      razorpay_event_id: string;
      event_type: string;
      payload_json: unknown;
      signature_valid: boolean;
      processing_status: "processing" | "processed" | "failed";
      attempt_count: number;
      processing_error: string | null;
    }
    const store: { eventRow: MockWebhookRow | null } = { eventRow: null };
    let shouldFailSettlementOnce = true;

    mockAdminClient.mockReturnValue({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn === "claim_razorpay_webhook_event") {
          const eventId = String(args.p_event_id);
          if (!store.eventRow) {
            store.eventRow = {
              razorpay_event_id: eventId,
              event_type: String(args.p_event_type),
              payload_json: args.p_payload_json,
              signature_valid: true,
              processing_status: "processing",
              attempt_count: 1,
              processing_error: null,
            };
            return { data: "claimed", error: null };
          }
          if (store.eventRow.processing_status === "failed") {
            store.eventRow.processing_status = "processing";
            store.eventRow.processing_error = null;
            store.eventRow.attempt_count += 1;
            return { data: "reclaimed", error: null };
          }
          if (store.eventRow.processing_status === "processed") {
            return { data: "already_processed", error: null };
          }
          return { data: "in_progress", error: null };
        }
        if (fn === "process_razorpay_payment_captured") {
          if (shouldFailSettlementOnce) {
            shouldFailSettlementOnce = false;
            return { data: null, error: { message: "transient pg deadlock" } };
          }
          return {
            data: { status: "captured", paymentId: "pay-1", profileId: profile1 },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        if (table !== "payment_webhook_events") {
          throw new Error(`Unexpected table: ${table}`);
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: store.eventRow, error: null }),
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: async () => {
              if (store.eventRow) {
                Object.assign(store.eventRow, patch);
              }
              return { error: null };
            },
          }),
        };
      },
    });

    // Attempt 1: settlement fails -> marks failed & returns 500 (never falsely marks duplicate!)
    const firstAttempt = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_state_1" },
        body,
      })
    );
    expect(firstAttempt.status).toBe(500);
    const firstJson = await firstAttempt.json();
    expect(firstJson.error).toBe("Webhook processing failed");
    expect(firstJson.error).not.toContain("deadlock");
    expect(store.eventRow?.processing_status).toBe("failed");

    // Attempt 2: Razorpay retries same event -> reclaimed cleanly -> succeeds (200 retried: true)
    const secondAttempt = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_state_1" },
        body,
      })
    );
    expect(secondAttempt.status).toBe(200);
    expect(await secondAttempt.json()).toEqual({ ok: true, retried: true });
    expect(store.eventRow?.processing_status).toBe("processed");
    expect(store.eventRow?.attempt_count).toBe(2);

    // Attempt 3: true duplicate after success -> 200 { ok: true, duplicate: true }
    const thirdAttempt = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_state_1" },
        body,
      })
    );
    expect(thirdAttempt.status).toBe(200);
    expect(await thirdAttempt.json()).toEqual({ ok: true, duplicate: true });

    // Attempt 4: admin manual reconciliation path when a webhook had failed
    if (store.eventRow) {
      store.eventRow.processing_status = "failed";
      store.eventRow.processing_error = "Temporary outage";
    }
    mockCtx.mockResolvedValue({
      userId: adminUser,
      email: "admin@biznexpedia.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const adminRetry = await reconcilePost(
      new Request("http://localhost/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: "evt_state_1" }),
      })
    );
    expect(adminRetry.status).toBe(200);
    expect(store.eventRow?.processing_status).toBe("processed");
  });

  it("F-02: supports distributed rate limiting via PostgreSQL RPC and Upstash REST, and throttles auth endpoints", async () => {
    // 1. Distributed Supabase PostgreSQL consume_rate_limit RPC
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    const rpcRateMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ allowed: true, remaining: 1, retry_after_seconds: 60 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ allowed: false, remaining: 0, retry_after_seconds: 42 }],
        error: null,
      });

    mockAdminClient.mockReturnValue({ rpc: rpcRateMock });

    const rl1 = await checkRateLimit("dist:key:1", 2, 60_000);
    const rl2 = await checkRateLimit("dist:key:1", 2, 60_000);
    expect(rl1.allowed).toBe(true);
    expect(rl2.allowed).toBe(false);
    expect(rl2.retryAfterSeconds).toBe(42);
    expect(rpcRateMock).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "dist:key:1",
      p_max_requests: 2,
      p_window_ms: 60_000,
    });

    // 2. Distributed Upstash Redis REST pipeline
    process.env.UPSTASH_REDIS_REST_URL = "https://upstash.example.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ result: "OK" }, { result: 11 }, { result: 35000 }],
    });
    vi.stubGlobal("fetch", fetchMock);

    const upstashBlocked = await checkRateLimit("redis:key:1", 10, 60_000);
    expect(upstashBlocked.allowed).toBe(false);
    expect(upstashBlocked.retryAfterSeconds).toBe(35);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://upstash.example.io/pipeline",
      expect.objectContaining({ method: "POST" })
    );

    // 3. Auth route throttling (login returns 429 + Retry-After when rate limit triggers)
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    mockSsrClient.mockReturnValue({
      auth: {
        signInWithPassword: async () => ({ error: { message: "Invalid credentials" } }),
        signUp: async () => ({ error: null }),
        resetPasswordForEmail: async () => ({ error: null }),
      },
    });

    for (let i = 0; i < 10; i++) {
      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.10" },
          body: JSON.stringify({ email: "user@biznexpedia.in", password: "WrongPassword1" }),
        })
      );
      expect(res.status).toBe(401);
    }
    const throttledLogin = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.10" },
        body: JSON.stringify({ email: "user@biznexpedia.in", password: "WrongPassword1" }),
      })
    );
    expect(throttledLogin.status).toBe(429);
    expect(Number(throttledLogin.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    // Register throttling after 5 requests
    for (let i = 0; i < 5; i++) {
      const regRes = await registerPost(
        new Request("http://localhost/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.11" },
          body: JSON.stringify({
            fullName: "Test User",
            email: `user${i}@biznexpedia.in`,
            password: "Password1",
            phoneCountryCode: "+91",
          }),
        })
      );
      expect(regRes.status).toBe(201);
    }
    const throttledReg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.11" },
        body: JSON.stringify({
          fullName: "Test User",
          email: "user6@biznexpedia.in",
          password: "Password1",
          phoneCountryCode: "+91",
        }),
      })
    );
    expect(throttledReg.status).toBe(429);

    // Forgot-password always returns generic 200 to avoid enumeration, then throttles at 429
    for (let i = 0; i < 5; i++) {
      const fgRes = await forgotPost(
        new Request("http://localhost/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.12" },
          body: JSON.stringify({ email: "victim@biznexpedia.in" }),
        })
      );
      expect(fgRes.status).toBe(200);
    }
    const throttledForgot = await forgotPost(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.12" },
        body: JSON.stringify({ email: "victim@biznexpedia.in" }),
      })
    );
    expect(throttledForgot.status).toBe(429);
  });

  it("F-05: redacts raw PostgreSQL/Storage error messages from client API responses", async () => {
    const rawPgLeak =
      'new row for relation "profiles" violates check constraint "chk_internal_secret_col"';
    const rawStorageLeak = "S3 Bucket internal-bucket-prod ACL denied: column owner_key missing";

    mockCtx.mockResolvedValue({
      userId: adminUser,
      email: "admin@biznexpedia.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });

    // 1. /api/profiles hides insertErr.message
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: "e4930733-9b15-4091-b8df-d8173528bfbd",
                      slug: "individual",
                      is_paid_required: false,
                      is_active: true,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: "23514", message: rawPgLeak },
              }),
            }),
          }),
        };
      },
    });
    const profRes = await profilesPost(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: "e4930733-9b15-4091-b8df-d8173528bfbd",
          displayName: "Safe Error Check",
          overview: "Testing safe error sanitization for API responses.",
          city: "Mumbai",
          state: "Maharashtra",
          sections: [],
        }),
      })
    );
    expect(profRes.status).toBe(500);
    const profJson = await profRes.json();
    expect(JSON.stringify(profJson)).not.toContain("chk_internal_secret_col");
    expect(JSON.stringify(profJson)).not.toContain("relation");

    // 2. /api/upload hides storage upload error details
    mockAdminClient.mockImplementation(() => {
      throw new Error("no service role key");
    });
    mockSsrClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: { id: profile1, owner_user_id: adminUser, editorial_status: "draft" },
                error: null,
              }),
            }),
          }),
        }),
      }),
      storage: {
        from: () => ({
          upload: async () => ({ error: { message: rawStorageLeak } }),
        }),
      },
    });
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" }));
    fd.append("purpose", "logo");
    fd.append("profileId", profile1);
    const upRes = await uploadPost(
      new Request("http://localhost/api/upload", { method: "POST", body: fd })
    );
    expect(upRes.status).toBe(500);
    const upJson = await upRes.json();
    expect(JSON.stringify(upJson)).not.toContain("internal-bucket-prod");

    // 3. /api/admin/profiles/[id]/action hides DB update error message
    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: profile1,
                editorial_status: "submitted",
                publication_status: "unpublished",
                category: { is_paid_required: false },
                owner: { email: "owner@example.in" },
              },
              error: null,
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({ data: null, error: { message: rawPgLeak } }),
            }),
          }),
        }),
      }),
    });
    const actRes = await adminActionPost(
      new Request(`http://localhost/api/admin/profiles/${profile1}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_review" }),
      }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(actRes.status).toBe(500);
    const actJson = await actRes.json();
    expect(JSON.stringify(actJson)).not.toContain("violates check constraint");

    // 4. /api/admin/articles and /api/admin/articles/taxonomy hide raw DB errors
    mockAdminClient.mockImplementation(() => {
      throw new Error("no service role key");
    });
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: "author-1", is_approved_author: true }, error: null }),
              }),
            }),
          };
        }
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { setting_value: { allow_approved_authors: true } }, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: null, error: { code: "23505", message: rawPgLeak } }),
            }),
          }),
        };
      },
    });
    const artRes = await adminArticlesPost(
      new Request("http://localhost/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Safe Article Title Example",
          summary: "Summary text longer than twenty characters for testing.",
          contentHtml: "<p>Full valid HTML content exceeding minimum required length cleanly.</p>",
          tagIds: [],
          references: [],
        }),
      })
    );
    expect(artRes.status).toBe(409);
    const artJson = await artRes.json();
    expect(JSON.stringify(artJson)).not.toContain("chk_internal_secret_col");

    const taxRes = await adminTaxonomyPost(
      new Request("http://localhost/api/admin/articles/taxonomy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "create_category",
          name: "Policy Reports",
          description: "Regulatory and policy analysis",
        }),
      })
    );
    expect(taxRes.status).toBe(409);
    const taxJson = await taxRes.json();
    expect(JSON.stringify(taxJson)).not.toContain("chk_internal_secret_col");
  });
});
