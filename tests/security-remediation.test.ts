import crypto from "crypto";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockAuditLog = vi.fn();
const mockRazorpayCreateOrder = vi.fn();

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: () => mockCtx(),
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
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockAuditLog(...args),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/razorpay/client", () => ({
  isRazorpayConfigured: () => true,
  getRazorpayInstance: () => ({
    orders: {
      create: (...args: unknown[]) => mockRazorpayCreateOrder(...args),
    },
  }),
  verifyRazorpayPaymentSignature: ({ orderId, paymentId, signature }: { orderId: string; paymentId: string; signature: string }) => {
    const expected = crypto.createHmac("sha256", "test_rzp_secret").update(`${orderId}|${paymentId}`).digest("hex");
    return signature === expected;
  },
  verifyRazorpayWebhookSignature: ({ rawBody, signature }: { rawBody: string; signature: string }) => {
    const expected = crypto.createHmac("sha256", "test_wh_secret").update(rawBody).digest("hex");
    return signature === expected;
  },
}));

import { POST as uploadPost, DELETE as uploadDelete } from "@/app/api/upload/route";
import { GET as profileGet, PATCH as profilePatch } from "@/app/api/profiles/[id]/route";
import { POST as profilesPost } from "@/app/api/profiles/route";
import { POST as profileSubmitPost } from "@/app/api/profiles/[id]/submit/route";
import { POST as rolesPost } from "@/app/api/admin/roles/route";
import { POST as adminActionPost } from "@/app/api/admin/profiles/[id]/action/route";
import { POST as verificationPost } from "@/app/api/verification/route";
import { GET as docUrlGet } from "@/app/api/admin/verification/document-url/route";
import { POST as createOrderPost } from "@/app/api/payments/create-order/route";
import { POST as verifyPaymentPost } from "@/app/api/payments/verify/route";
import { POST as razorpayWebhookPost } from "@/app/api/webhooks/razorpay/route";
import { GET as authCallbackGet } from "@/app/auth/callback/route";
import { getHomepageDiscoveryData, searchPublishedProfiles } from "@/lib/data/public-profiles";
import nextConfig from "../next.config";

describe("Security Hardening — SQL Architecture, RPCs, RLS & Privileges", () => {
  it("1-2. removes non-invoker views, locks direct profiles & reviews SELECT, and exposes safe SECURITY DEFINER RPCs", () => {
    // No security_invoker = false views remain
    expect(sql0002).toMatch(/DROP VIEW IF EXISTS public\.public_profiles;/i);
    expect(sql0002).toMatch(/DROP VIEW IF EXISTS public\.public_reviews;/i);
    expect(sql0002).not.toMatch(/CREATE(\s+OR\s+REPLACE)?\s+VIEW/i);

    // Anon has zero direct SELECT on public.profiles or public.reviews
    expect(sql0002).not.toMatch(/ON TABLE public\.profiles TO anon;/i);
    expect(sql0002).not.toMatch(/ON TABLE public\.reviews TO anon;/i);
    expect(sql0002).not.toMatch(/CREATE POLICY "Anon read published profiles"/i);
    expect(sql0002).not.toMatch(/CREATE POLICY "Anon read approved reviews"/i);

    // Authenticated direct SELECT on profiles is strictly owner or editorial staff
    expect(sql0002).toMatch(
      /CREATE POLICY "Authenticated read accessible profiles"\s+ON public\.profiles FOR SELECT\s+TO authenticated\s+USING \(\s*owner_user_id = \(SELECT auth\.uid\(\)\)\s+OR \(SELECT public\.is_editorial_staff\(\)\)\s*\);/i
    );

    // Authenticated direct SELECT on reviews is strictly author or admin
    expect(sql0002).toMatch(
      /CREATE POLICY "Authenticated read accessible reviews"\s+ON public\.reviews FOR SELECT\s+TO authenticated\s+USING \(author_user_id = \(SELECT auth\.uid\(\)\) OR \(SELECT public\.is_admin\(\)\)\);/i
    );

    // Public RPCs use SECURITY DEFINER + SET search_path = '' + explicit EXECUTE grants + omit sensitive columns
    for (const fnName of [
      "get_published_category_counts",
      "get_public_profiles",
      "get_public_profile_by_slug",
      "get_public_reviews",
    ]) {
      const fnBlock = sql0003.match(
        new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fnName}[\\s\\S]*?\\$\\$;`, "i")
      );
      expect(fnBlock).not.toBeNull();
      const body = fnBlock?.[0] ?? "";
      expect(body).toMatch(/SECURITY DEFINER/i);
      expect(body).toMatch(/SET search_path = ''/i);
      for (const sensitiveCol of [
        "owner_user_id",
        "editorial_status",
        "payment_status",
        "subscription_status",
        "published_by",
        "rejected_reason",
        "suspended_reason",
        "author_user_id",
        "moderated_by",
      ]) {
        expect(body).not.toContain(sensitiveCol);
      }
    }

    // Public frontend/discovery helpers query RPCs cleanly without direct table access
    for (const relPath of [
      "src/lib/data/public-profiles.ts",
      "src/app/(public)/profiles/[slug]/page.tsx",
      "src/app/sitemap.ts",
    ]) {
      const content = fs.readFileSync(path.join(rootDir, relPath), "utf8");
      expect(content).not.toContain('.from("profiles")');
      expect(content).not.toContain('.from("public_profiles")');
      expect(content).toContain(".rpc(");
      for (const sensitiveCol of [
        "owner_user_id",
        "editorial_status",
        "payment_status",
        "subscription_status",
        "published_by",
        "rejected_reason",
        "suspended_reason",
      ]) {
        expect(content).not.toContain(sensitiveCol);
      }
    }
  });

  it("3-4. verifies is_published_profile helper, contributor isolation, and child table RLS", () => {
    expect(sql0002).toMatch(
      /CREATE OR REPLACE FUNCTION public\.is_published_profile\(p_profile_id UUID\)[\s\S]*?SECURITY DEFINER\s+SET search_path = ''/i
    );
    expect(sql0002).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.is_published_profile\(UUID\) TO anon, authenticated, service_role;/i
    );
    expect(sql0002).toMatch(
      /CREATE POLICY "Anon read published field values"[\s\S]*?public\.is_published_profile\(profile_id\)[\s\S]*?cf\.is_public = TRUE/i
    );
    expect(sql0002).toMatch(
      /CREATE POLICY "Anon read published sections"[\s\S]*?public\.is_published_profile\(profile_id\)/i
    );
    expect(sql0002).toMatch(
      /CREATE POLICY "Anon read published media"[\s\S]*?public\.is_published_profile\(profile_id\)/i
    );
  });

  it("5-6. enforces atomic submit_profile transaction RPC and Storage/DB lock alignment", () => {
    const submitFn = sql0003.match(
      /CREATE OR REPLACE FUNCTION public\.submit_profile\(p_profile_id UUID\)[\s\S]*?\$\$;/i
    )?.[0] ?? "";
    expect(submitFn).toMatch(/SECURITY DEFINER\s+SET search_path = ''/i);
    expect(submitFn).toMatch(/FOR UPDATE/i);
    expect(submitFn).toMatch(/v_profile\.owner_user_id <> v_uid/i);
    expect(submitFn).toMatch(/v_from_status NOT IN \('draft', 'changes_requested'\)/i);
    expect(submitFn).toMatch(/INSERT INTO public\.profile_revisions/i);
    expect(submitFn).toMatch(/INSERT INTO public\.submissions/i);
    expect(submitFn).toMatch(/INSERT INTO public\.submission_events/i);
    expect(sql0003).toMatch(
      /REVOKE ALL ON FUNCTION public\.submit_profile\(UUID\) FROM PUBLIC, anon, service_role;\s+GRANT EXECUTE ON FUNCTION public\.submit_profile\(UUID\) TO authenticated;/i
    );

    expect(sql0002).toMatch(
      /CREATE POLICY "Users upload own profile-media"[\s\S]*?p\.editorial_status IN \('draft', 'changes_requested'\)/i
    );
    expect(sql0002).toMatch(
      /CREATE POLICY "Users update own profile-media"[\s\S]*?NOT EXISTS \(\s*SELECT 1 FROM public\.profile_media pm/i
    );
  });

  it("7-10. enforces super_admin roles, pending reviews, author-bound correction_notes, and append-only audit_logs", () => {
    expect(sql0002).toMatch(/CREATE POLICY "Only super_admin manages roles"\s+ON public\.user_roles FOR ALL[\s\S]*?has_role\('super_admin'\)/i);
    expect(sql0002).toMatch(/CREATE POLICY "Authenticated users submit pending reviews"[\s\S]*?author_user_id[\s\S]*?status = 'pending'[\s\S]*?moderated_by IS NULL[\s\S]*?is_published_profile\(profile_id\)/i);
    expect(sql0002).toMatch(/CREATE POLICY "Editorial staff create correction notes"[\s\S]*?is_editorial_staff\(\)[\s\S]*?author_id = \(SELECT auth\.uid\(\)\)/i);
    expect(sql0002).toMatch(/GRANT SELECT, INSERT ON TABLE public\.audit_logs TO service_role;/i);
    expect(sql0002).toMatch(/CREATE TRIGGER trg_audit_logs_append_only\s+BEFORE UPDATE OR DELETE ON public\.audit_logs/i);
    expect(sql0001).toMatch(/REVOKE ALL ON FUNCTION public\.handle_new_auth_user\(\) FROM PUBLIC, anon, authenticated, service_role;/i);
    expect(sql0002).toMatch(/REVOKE ALL ON SEQUENCE public\.biznex_id_seq FROM PUBLIC, anon, authenticated, service_role;/i);
  });
});

describe("Security Hardening — Public Discovery, API Concurrency, Verification & Payments", () => {
  const user1 = "11111111-1111-4111-8111-111111111111";
  const user2 = "22222222-2222-4222-8222-222222222222";
  const profile1 = "550e8400-e29b-41d4-a716-446655440000";
  const profile2 = "660e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "test_wh_secret";
  });

  function makeUploadRequest(purpose: string, profileId: string) {
    const fd = new FormData();
    const bytes = purpose === "verification" ? new Uint8Array([37, 80, 68, 70]) : new Uint8Array([137, 80, 78, 71]);
    const mime = purpose === "verification" ? "application/pdf" : "image/png";
    const name = purpose === "verification" ? "doc.pdf" : "logo.png";
    fd.append("file", new File([bytes], name, { type: mime }));
    fd.append("purpose", purpose);
    fd.append("profileId", profileId);
    return new Request("http://localhost/api/upload", { method: "POST", body: fd });
  }

  it("executes public discovery, search, and category count RPC integrations cleanly without private fields", async () => {
    const sampleRpcRow = {
      id: profile1,
      biznex_id: "BNP-BIZ-2026-001001",
      slug: "acme-india",
      category_id: "cat-biz",
      display_name: "Acme India",
      tagline: "Precision Engineering",
      overview: "Mumbai industrial firm",
      primary_industry_or_role: "Manufacturing",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      logo_url: "",
      cover_url: "",
      verification_status: "verified",
      is_featured: true,
      featured_rank: 1,
      published_at: "2026-12-01T00:00:00Z",
      view_count: 42,
      updated_at: "2026-12-01T00:00:00Z",
      category_json: {
        id: "cat-biz",
        slug: "business",
        name: "Businesses",
        singular_name: "Business",
        icon: "Building2",
        id_prefix: "BIZ",
      },
      total_count: 1,
    };

    const rpcMock = vi.fn(async (fnName: string) => {
      if (fnName === "get_published_category_counts") {
        return { data: [{ slug: "business", published_count: 1 }], error: null };
      }
      return { data: [sampleRpcRow], error: null };
    });
    mockSsrClient.mockReturnValue({ rpc: rpcMock });

    const home = await getHomepageDiscoveryData();
    expect(home.featured).toHaveLength(1);
    expect(home.featured[0]?.category?.slug).toBe("business");
    expect(home.categoryCounts.business).toBe(1);
    expect((home.featured[0] as unknown as Record<string, unknown>).owner_user_id).toBeUndefined();

    const search = await searchPublishedProfiles({
      q: "Acme",
      category: "business",
      state: "Maharashtra",
      verifiedOnly: true,
    });
    expect(search.total).toBe(1);
    expect(search.items[0]?.display_name).toBe("Acme India");
    expect(rpcMock).toHaveBeenCalledWith(
      "get_public_profiles",
      expect.objectContaining({
        p_query: "Acme",
        p_category_slug: "business",
        p_state: "Maharashtra",
        p_verified_only: true,
      })
    );
  });

  it("rejects cross-user and traversal verification paths and unregistered signed URLs", async () => {
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "c1@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    for (const badPath of [
      `${user2}/${profile1}/verification/secret.pdf`,
      `${user1}/${profile2}/verification/other-profile.pdf`,
      `${user1}/${profile1}/verification/../escape.pdf`,
      `${user1}/${profile1}/verification/nested/file.pdf`,
      `/${user1}/${profile1}/verification/abs.pdf`,
      `${user1}\\${profile1}\\verification\\win.pdf`,
    ]) {
      const res = await verificationPost(
        new Request("http://localhost/api/verification", {
          method: "POST",
          body: JSON.stringify({
            profileId: profile1,
            applicantStatement: "Registered entity in Bengaluru applying for verification.",
            documents: [
              {
                documentType: "Certificate",
                storagePath: badPath,
                fileName: "doc.pdf",
                mimeType: "application/pdf",
                fileSizeBytes: 1024,
              },
            ],
          }),
        })
      );
      expect(res.status).toBe(400);
    }

    mockCtx.mockResolvedValue({
      userId: "admin-1",
      email: "admin@example.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const traversalDocRes = await docUrlGet(
      new Request(`http://localhost/api/admin/verification/document-url?path=${encodeURIComponent("../secret.pdf")}`)
    );
    expect(traversalDocRes.status).toBe(400);

    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }),
    });
    const missingDbDocRes = await docUrlGet(
      new Request(
        `http://localhost/api/admin/verification/document-url?path=${encodeURIComponent(
          `${user1}/${profile1}/verification/123-abc.pdf`
        )}`
      )
    );
    expect(missingDbDocRes.status).toBe(404);
  });

  it("handles atomic submit_profile RPC results & concurrency and closes upload/PATCH TOCTOU", async () => {
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "c1@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    // 1. submit_profile RPC maps concurrent/duplicate submit error (22023) to HTTP 409
    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "22023", message: "Cannot submit profile from editorial status: submitted" },
      }),
    });
    const dupSubmitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${profile1}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(dupSubmitRes.status).toBe(409);

    // 2. submit_profile RPC maps ownership error (42501) to HTTP 403 and incomplete fields to HTTP 400
    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "42501", message: "Only the profile owner can submit for review" },
      }),
    });
    const forbiddenSubmitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${profile1}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(forbiddenSubmitRes.status).toBe(403);

    // 3. submit_profile RPC success returns submission and revisionNumber
    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: {
          submission: { id: "sub-1", status: "submitted" },
          revisionNumber: 2,
          isResubmission: true,
          fromStatus: "changes_requested",
          displayName: "Acme India",
          biznexId: "BNP-BIZ-2026-001001",
        },
        error: null,
      }),
    });
    const okSubmitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${profile1}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(okSubmitRes.status).toBe(200);
    expect(await okSubmitRes.json()).toMatchObject({ ok: true, revisionNumber: 2 });

    // 4. Concurrent upload cleans up orphan file and returns 409
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [{ id: "sub-race", user_id: user1, status: "active", ends_at: "2028-01-01T00:00:00Z" }],
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ count: 0, error: null }),
              is: () => ({
                maybeSingle: async () => ({
                  data: { id: profile1, owner_user_id: user1, editorial_status: "draft" },
                }),
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: () => ({
                in: () => ({
                  is: () => ({
                    select: () => ({
                      maybeSingle: async () => ({ data: null }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      },
      storage: { from: () => ({ upload: uploadMock, remove: removeMock }) },
    });
    const raceUploadRes = await uploadPost(makeUploadRequest("gallery", profile1));
    expect(raceUploadRes.status).toBe(409);
    expect(removeMock).toHaveBeenCalledTimes(1);

    // 5. Concurrent PATCH returns 409 before modifying child tables
    const sectionsDeleteMock = vi.fn();
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profile_sections") return { delete: sectionsDeleteMock };
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                maybeSingle: async () => ({
                  data: { id: profile1, owner_user_id: user1, category_id: "cat-1", editorial_status: "draft" },
                }),
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              is: () => ({
                eq: () => ({
                  in: () => ({
                    select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
                  }),
                }),
              }),
            }),
          }),
        };
      },
    });
    const racePatchRes = await profilePatch(
      new Request(`http://localhost/api/profiles/${profile1}`, {
        method: "PATCH",
        body: JSON.stringify({
          categoryId: "550e8400-e29b-41d4-a716-446655440001",
          displayName: "Updated During Race",
          city: "Pune",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(racePatchRes.status).toBe(409);
    expect(sectionsDeleteMock).not.toHaveBeenCalled();
  });

  it("prevents refunded payment signature replay, preserves paid status on failed renewals, and rejects duplicate active orders", async () => {
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "c1@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    // 1. Replay of verify signature against already-refunded payment returns 409
    const sig = crypto
      .createHmac("sha256", "test_rzp_secret")
      .update("order_refunded_1|pay_refunded_1")
      .digest("hex");

    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "pay-ref", status: "refunded", razorpay_signature_verified: true },
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const replayVerifyRes = await verifyPaymentPost(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        body: JSON.stringify({
          profileId: profile1,
          razorpay_order_id: "order_refunded_1",
          razorpay_payment_id: "pay_refunded_1",
          razorpay_signature: sig,
        }),
      })
    );
    expect(replayVerifyRes.status).toBe(409);

    // 2. Active paid subscription cannot create duplicate order (409)
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: profile1,
                      biznex_id: "BNP-BIZ-2026-001001",
                      owner_user_id: user1,
                      payment_status: "paid",
                      subscription_status: "active",
                      category: { slug: "business", singular_name: "Business", is_paid_required: true, default_plan_amount_paise: 199900 },
                    },
                  }),
                }),
              }),
            }),
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
      },
    });
    const dupOrderRes = await createOrderPost(
      new Request("http://localhost/api/payments/create-order", {
        method: "POST",
        body: JSON.stringify({ profileId: profile1 }),
      })
    );
    expect(dupOrderRes.status).toBe(409);
    expect(mockRazorpayCreateOrder).not.toHaveBeenCalled();

    // 3. Failed renewal webhook uses transactional process_razorpay_payment_failed RPC
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const webhookUpdates: Array<Record<string, unknown>> = [];
    mockAdminClient.mockReturnValue({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        if (fn === "claim_razorpay_webhook_event") {
          return { data: "claimed", error: null };
        }
        if (fn === "process_razorpay_payment_failed") {
          return {
            data: { status: "failed_recorded", paymentId: "pay-new", profileId: profile1, userId: user1 },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        if (table === "payment_webhook_events") {
          return {
            update: (payload: Record<string, unknown>) => {
              webhookUpdates.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    });

    const failBody = JSON.stringify({
      event: "payment.failed",
      payload: { payment: { entity: { id: "pay_fail_1", order_id: "order_renew_fail", error_description: "Declined" } } },
    });
    const failSig = crypto.createHmac("sha256", "test_wh_secret").update(failBody).digest("hex");
    const failWhRes = await razorpayWebhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": failSig, "x-razorpay-event-id": "evt_fail_1" },
        body: failBody,
      })
    );
    expect(failWhRes.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === "process_razorpay_payment_failed")).toBe(true);
    expect(webhookUpdates.some((u) => u.processing_status === "processed")).toBe(true);
  });

  it("blocks cross-user GET, blocks editor publication actions, and enforces super_admin role rules", async () => {
    mockCtx.mockResolvedValue({
      userId: user2,
      email: "c2@example.in",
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
              maybeSingle: async () => ({
                data: { id: profile1, owner_user_id: user1, editorial_status: "draft" },
              }),
            }),
          }),
        }),
      }),
    });

    const otherGetRes = await profileGet(
      new Request(`http://localhost/api/profiles/${profile1}`),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(otherGetRes.status).toBe(403);

    // Editor cannot publish profiles (403)
    mockCtx.mockResolvedValue({
      userId: "editor-1",
      email: "editor@example.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: profile1,
                owner_user_id: user1,
                editorial_status: "approved",
                publication_status: "unpublished",
                payment_status: "not_required",
                subscription_status: "not_applicable",
                category: { is_paid_required: false },
              },
            }),
          }),
        }),
      }),
    });
    const editorPubRes = await adminActionPost(
      new Request(`http://localhost/api/admin/profiles/${profile1}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(editorPubRes.status).toBe(403);

    // Admin (non-super_admin) cannot grant super_admin (403)
    mockCtx.mockResolvedValue({
      userId: "admin-1",
      email: "admin@example.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const adminEscRes = await rolesPost(
      new Request("http://localhost/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({ userId: user2, role: "super_admin", action: "grant" }),
      })
    );
    expect(adminEscRes.status).toBe(403);
  });

  it("rejects traversal/invalid upload purpose, escapes JSON-LD XSS, blocks open redirects, and emits HTTP security headers", async () => {
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "c1@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "logo.html", { type: "image/png" }));
    fd.append("purpose", "../escape");
    fd.append("profileId", profile1);
    const badPurposeRes = await uploadPost(
      new Request("http://localhost/api/upload", { method: "POST", body: fd })
    );
    expect(badPurposeRes.status).toBe(400);

    // JSON-LD script block escapes '<' to prevent </script> breakout XSS
    const slugPageSrc = fs.readFileSync(
      path.join(rootDir, "src/app/(public)/profiles/[slug]/page.tsx"),
      "utf8"
    );
    expect(slugPageSrc).toContain('.replace(/</g, "\\\\u003c")');

    // Auth callback blocks protocol-relative // and /\ open redirects
    mockSsrClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: async () => ({ error: null }),
      },
    });
    for (const evilNext of ["//evil.com", "/\\evil.com", "https://evil.com"]) {
      const cbRes = await authCallbackGet(
        new Request(`https://biznexpedia.in/auth/callback?code=valid-code&next=${encodeURIComponent(evilNext)}`)
      );
      expect(cbRes.status).toBe(307);
      expect(cbRes.headers.get("location")).toBe("https://biznexpedia.in/dashboard");
    }

    // Security headers configured in next.config.ts
    expect(nextConfig.poweredByHeader).toBe(false);
    const headerRules = await nextConfig.headers?.();
    const globalHeaders = headerRules?.[0]?.headers ?? [];
    const headerMap = new Map(globalHeaders.map((h) => [h.key, h.value]));
    expect(headerMap.get("X-Frame-Options")).toBe("DENY");
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(headerMap.get("Content-Security-Policy")).toContain("https://checkout.razorpay.com");
    expect(headerMap.get("Content-Security-Policy")).toContain("https://*.supabase.co");
  });

  it("cancels tied subscription on full refund webhook", async () => {
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const webhookUpdates: Array<Record<string, unknown>> = [];

    mockAdminClient.mockReturnValue({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        if (fn === "claim_razorpay_webhook_event") {
          return { data: "claimed", error: null };
        }
        if (fn === "process_razorpay_payment_refunded") {
          return {
            data: { status: "refunded", paymentId: "pay-paid-1", profileId: profile1, isFullRefund: true },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        if (table === "payment_webhook_events") {
          return {
            update: (payload: Record<string, unknown>) => {
              webhookUpdates.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    });

    const refundBody = JSON.stringify({
      event: "refund.processed",
      payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_ok_1", amount: 199900 } } },
    });
    const refundSig = crypto.createHmac("sha256", "test_wh_secret").update(refundBody).digest("hex");
    const refundRes = await razorpayWebhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": refundSig, "x-razorpay-event-id": "evt_rfnd_1" },
        body: refundBody,
      })
    );
    expect(refundRes.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === "process_razorpay_payment_refunded")).toBe(true);
    expect(webhookUpdates.some((u) => u.processing_status === "processed")).toBe(true);
  });

  it("saves IND draft with optional fields blank via SSR client even without SUPABASE_SERVICE_ROLE_KEY", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "contributor@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    const indCategoryId = "e4930733-9b15-4091-b8df-d8173528bfbd";
    const fieldValuesUpsertMock = vi.fn().mockResolvedValue({ error: null });
    const profileInsertMock = vi.fn(() => ({
      select: () => ({
        single: async () => ({
          data: {
            id: profile1,
            biznex_id: "BNP-IND-2026-001001",
            owner_user_id: user1,
            category_id: indCategoryId,
            display_name: "Vaibhav Gadhave",
            editorial_status: "draft",
            publication_status: "unpublished",
          },
          error: null,
        }),
      }),
    }));

    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: indCategoryId, slug: "individual", is_paid_required: false, is_active: true },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "profiles") {
          return { insert: profileInsertMock };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: async () => ({
                data: [{ id: "cf-1", field_key: "current_role_title" }],
                error: null,
              }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return { upsert: fieldValuesUpsertMock };
        }
        throw new Error(`Unexpected table query: ${table}`);
      },
    });

    // Ensure createAdminClient is never required by POST /api/profiles for contributor draft creation
    mockAdminClient.mockImplementation(() => {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.");
    });

    const res = await profilesPost(
      new Request("http://localhost:3000/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: indCategoryId,
          displayName: "Vaibhav Gadhave",
          tagline: "B.Tech Computer Technology Student, Full-Stack Developer & Data Analytics Enthusiast",
          overview: "Indian software engineering student based in Nagpur, Maharashtra.",
          description: "",
          primaryIndustryOrRole: "Software Engineering",
          establishedYear: 2023,
          addressLine1: "",
          addressLine2: "",
          city: "Nagpur",
          district: "",
          state: "Maharashtra",
          pinCode: "",
          country: "India",
          publicEmail: "",
          publicPhoneCountryCode: "+91",
          publicPhone: "",
          websiteUrl: "",
          socialLinks: { linkedin: "", x: "", instagram: "", youtube: "" },
          logoUrl: "",
          coverUrl: "",
          fieldValues: { current_role_title: "B.Tech Student" },
          sections: [],
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.profile.id).toBe(profile1);
    expect(body.profile.editorial_status).toBe("draft");
    expect(fieldValuesUpsertMock).toHaveBeenCalledTimes(1);

    // Also verify PATCH /api/profiles/[id] falls back cleanly to SSR client when createAdminClient throws
    const ssrUpdateMock = vi.fn(() => ({
      eq: () => ({
        is: () => ({
          eq: () => ({
            in: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: { id: profile1, display_name: "Vaibhav Gadhave", editorial_status: "draft" },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    }));
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: profile1,
                      owner_user_id: user1,
                      category_id: indCategoryId,
                      editorial_status: "draft",
                    },
                  }),
                }),
              }),
            }),
            update: ssrUpdateMock,
          };
        }
        if (table === "profile_sections") {
          return { delete: () => ({ eq: async () => ({ error: null }) }) };
        }
        return { select: () => ({ eq: async () => ({ data: [] }) }) };
      },
    });

    const patchRes = await profilePatch(
      new Request(`http://localhost:3000/api/profiles/${profile1}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: indCategoryId,
          displayName: "Vaibhav Gadhave",
          city: "Nagpur",
          state: "Maharashtra",
          sections: [],
        }),
      }),
      { params: Promise.resolve({ id: profile1 }) }
    );
    expect(patchRes.status).toBe(200);
  });

  it("handles PNG/JPEG/WebP logo, cover, gallery uploads, validation errors, and deletion cleanly", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mockCtx.mockResolvedValue({
      userId: user1,
      email: "c1@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    const profileUpdates: Array<Record<string, unknown>> = [];
    const removeStorageMock = vi.fn().mockResolvedValue({ error: null });
    const deleteMediaEqMock = vi.fn().mockResolvedValue({ error: null });

    mockAdminClient.mockImplementation(() => {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.");
    });

    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: { id: profile1, owner_user_id: user1, editorial_status: "draft" },
                    error: null,
                  }),
                }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              profileUpdates.push(payload);
              return {
                eq: (col?: string) => {
                  if (col === "id") {
                    return {
                      eq: () => ({
                        in: () => ({
                          is: () => ({
                            select: () => ({
                              maybeSingle: async () => ({ data: { id: profile1 }, error: null }),
                            }),
                          }),
                        }),
                      }),
                      then: (cb: (v: { error: null }) => void) => Promise.resolve(cb({ error: null })),
                    };
                  }
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        }
        if (table === "profile_media") {
          return {
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: { id: "770e8400-e29b-41d4-a716-446655440000", ...row },
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: deleteMediaEqMock,
              }),
            }),
            select: () => ({
              eq: () => ({
                eq: (col: string, val: unknown) => {
                  if (col === "media_type" && val === "gallery") {
                    return Promise.resolve({ count: 0, error: null });
                  }
                  return {
                    maybeSingle: async () => ({
                      data: {
                        id: "770e8400-e29b-41d4-a716-446655440000",
                        storage_bucket: "profile-media",
                        storage_path: `${user1}/${profile1}/gallery/123-abc.png`,
                      },
                      error: null,
                    }),
                  };
                },
              }),
            }),
          };
        }
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [{ id: "sub-prem", user_id: user1, status: "active", ends_at: "2028-01-01T00:00:00Z" }],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (["admin_settings", "user_profiles", "article_authors", "subscriptions", "article_media"].includes(table)) {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
                is: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
                maybeSingle: async () => ({ data: null, error: null }),
              }),
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
      storage: {
        from: () => ({
          upload: vi.fn().mockResolvedValue({ error: null }),
          remove: removeStorageMock,
          getPublicUrl: (p: string) => ({
            data: { publicUrl: `https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/${p}` },
          }),
        }),
      },
    });

    // Reject unsupported SVG MIME type
    const badMimeFd = new FormData();
    badMimeFd.append("file", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));
    badMimeFd.append("purpose", "logo");
    badMimeFd.append("profileId", profile1);
    const badMimeRes = await uploadPost(new Request("http://localhost:3000/api/upload", { method: "POST", body: badMimeFd }));
    expect(badMimeRes.status).toBe(400);

    // Reject > 5 MB file
    const hugeFd = new FormData();
    hugeFd.append("file", new File([new Uint8Array(5 * 1024 * 1024 + 10)], "huge.png", { type: "image/png" }));
    hugeFd.append("purpose", "cover");
    hugeFd.append("profileId", profile1);
    const hugeRes = await uploadPost(new Request("http://localhost:3000/api/upload", { method: "POST", body: hugeFd }));
    expect(hugeRes.status).toBe(400);

    // Succeed PNG logo upload & persist logo_url
    const logoFd = new FormData();
    logoFd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "avatar.png", { type: "image/png" }));
    logoFd.append("purpose", "logo");
    logoFd.append("profileId", profile1);
    const logoRes = await uploadPost(new Request("http://localhost:3000/api/upload", { method: "POST", body: logoFd }));
    expect(logoRes.status).toBe(200);
    const logoJson = await logoRes.json();
    expect(logoJson.publicUrl).toContain("/profile-media/");
    expect(profileUpdates.some((u) => typeof u.logo_url === "string" && u.logo_url.includes("/logo/"))).toBe(true);

    // Succeed JPEG cover upload & persist cover_url
    const coverFd = new FormData();
    coverFd.append("file", new File([new Uint8Array([255, 216, 255])], "banner.jpg", { type: "image/jpeg" }));
    coverFd.append("purpose", "cover");
    coverFd.append("profileId", profile1);
    const coverRes = await uploadPost(new Request("http://localhost:3000/api/upload", { method: "POST", body: coverFd }));
    expect(coverRes.status).toBe(200);
    const coverJson = await coverRes.json();
    expect(coverJson.publicUrl).toContain("/cover/");

    // Succeed WebP gallery upload
    const galleryFd = new FormData();
    galleryFd.append("file", new File([new Uint8Array([82, 73, 70, 70])], "photo.webp", { type: "image/webp" }));
    galleryFd.append("purpose", "gallery");
    galleryFd.append("profileId", profile1);
    const galleryRes = await uploadPost(new Request("http://localhost:3000/api/upload", { method: "POST", body: galleryFd }));
    expect(galleryRes.status).toBe(200);
    const galleryJson = await galleryRes.json();
    expect(galleryJson.media.media_type).toBe("gallery");

    // Delete gallery media cleans up storage + profile_media row
    const delRes = await uploadDelete(
      new Request(
        `http://localhost:3000/api/upload?mediaId=770e8400-e29b-41d4-a716-446655440000&profileId=${profile1}`,
        { method: "DELETE" }
      )
    );
    expect(delRes.status).toBe(200);
    expect(removeStorageMock).toHaveBeenCalledTimes(1);
    expect(deleteMediaEqMock).toHaveBeenCalledTimes(1);
  });
});
