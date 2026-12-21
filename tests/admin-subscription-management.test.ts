import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockLogAuditEvent = vi.fn().mockResolvedValue(undefined);
const mockDispatchNotification = vi.fn().mockResolvedValue(undefined);
const mockGetEntitlement = vi.fn();
const mockGetConfig = vi.fn();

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

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

vi.mock("@/lib/subscriptions/account-entitlements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/subscriptions/account-entitlements")>();
  return {
    ...actual,
    getAccountSubscriptionConfig: (...args: unknown[]) => mockGetConfig(...args),
    getUserAccountEntitlement: (...args: unknown[]) => mockGetEntitlement(...args),
  };
});

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "99999999-9999-4999-8999-999999999999";
const REQ_ID = "33333333-3333-4333-8333-333333333333";

function buildMockDb(handlers: Record<string, (op: { method: string; args: unknown[] }) => unknown>) {
  const deletedTables: string[] = [];
  const insertedRows: Array<{ table: string; row: unknown }> = [];
  const updatedRows: Array<{ table: string; row: unknown }> = [];

  const db = {
    deletedTables,
    insertedRows,
    updatedRows,
    storage: {
      from: () => ({
        createSignedUrl: vi.fn().mockResolvedValue({
          data: { signedUrl: "https://example.supabase.co/signed-proof" },
          error: null,
        }),
      }),
    },
    from: (table: string) => {
      const state: { method: string; args: unknown[]; payload?: unknown } = {
        method: "select",
        args: [],
      };
      const chain: Record<string, unknown> = {
        select: (...args: unknown[]) => {
          state.args.push({ select: args });
          return chain;
        },
        insert: (row: unknown) => {
          state.method = "insert";
          state.payload = row;
          insertedRows.push({ table, row });
          return chain;
        },
        update: (row: unknown) => {
          state.method = "update";
          state.payload = row;
          updatedRows.push({ table, row });
          return chain;
        },
        upsert: (row: unknown) => {
          state.method = "upsert";
          state.payload = row;
          updatedRows.push({ table, row });
          return Promise.resolve({ error: null });
        },
        delete: () => {
          deletedTables.push(table);
          state.method = "delete";
          return chain;
        },
        eq: (...args: unknown[]) => {
          state.args.push({ eq: args });
          return chain;
        },
        in: (...args: unknown[]) => {
          state.args.push({ in: args });
          return chain;
        },
        order: (...args: unknown[]) => {
          state.args.push({ order: args });
          return chain;
        },
        limit: (...args: unknown[]) => {
          state.args.push({ limit: args });
          return chain;
        },
        single: () => {
          const fn = handlers[`${table}:${state.method}`] ?? handlers[table];
          return Promise.resolve(
            fn ? fn({ method: state.method, args: state.args }) : { data: { id: "sub-new-1" }, error: null }
          );
        },
        maybeSingle: () => {
          const fn = handlers[`${table}:${state.method}`] ?? handlers[table];
          return Promise.resolve(
            fn ? fn({ method: state.method, args: state.args }) : { data: null, error: null }
          );
        },
        then: (resolve: (val: unknown) => unknown) => {
          const fn = handlers[`${table}:${state.method}`] ?? handlers[table];
          const res = fn
            ? fn({ method: state.method, args: state.args })
            : { data: [], error: null };
          return Promise.resolve(res).then(resolve);
        },
      };
      return chain;
    },
  };
  return db;
}

describe("Admin Subscription Management & RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-placeholder";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-placeholder";

    mockGetConfig.mockResolvedValue({
      individual_premium_amount_paise: 29900,
      business_premium_amount_paise: 49900,
      validity_days: 365,
      grace_period_days: 0,
      individual_free_max_gallery_images: 0,
      individual_premium_max_gallery_images: 10,
      business_free_max_gallery_images: 0,
      business_premium_max_gallery_images: 10,
      max_images_per_article: 10,
      max_image_size_bytes: 5 * 1024 * 1024,
      max_premium_storage_bytes: 500 * 1024 * 1024,
    });

    mockGetEntitlement.mockResolvedValue({
      userId: USER_ID,
      accountType: "business",
      planTier: "free",
      planCode: "business_free",
      planLabel: "Free",
      upgradePricePaise: 49900,
      validityDays: 365,
      isPremiumActive: false,
      isExpired: false,
      subscriptionStatus: "free",
      startsAt: null,
      expiresAt: null,
      grantSource: null,
      grantReason: null,
    });
  });

  it("1. Offline payment manual activation requires amount/UTR/date and never fabricates Razorpay rows", async () => {
    const db = buildMockDb({
      user_profiles: () => ({
        data: { id: USER_ID, email: "founder@biz.in", full_name: "Biz Founder", account_type: "business" },
        error: null,
      }),
      "article_subscriptions:insert": () => ({ data: { id: "sub-offline-1" }, error: null }),
    });
    mockAdminClient.mockReturnValue(db);

    const { adminActivateUserSubscription } = await import("@/lib/subscriptions/admin-actions");

    const invalidRes = await adminActivateUserSubscription({
      targetUserId: USER_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      activationMethod: "offline_payment",
      validityDays: 365,
      reason: "Verified offline NEFT payment",
    });
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.status).toBe(400);

    const validRes = await adminActivateUserSubscription({
      targetUserId: USER_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      activationMethod: "offline_payment",
      validityDays: 365,
      reason: "Verified NEFT UTR in HDFC ledger",
      paymentAmountRupees: 499,
      transactionRef: "UTR499HDFC001",
      paymentDate: "2026-12-19",
    });

    expect(validRes.ok).toBe(true);
    expect(validRes.subscriptionId).toBe("sub-offline-1");
    expect(db.insertedRows.some((r) => r.table === "article_payments" || r.table === "payments")).toBe(
      false
    );
    const insertedSub = db.insertedRows.find((r) => r.table === "article_subscriptions")
      ?.row as Record<string, unknown>;
    expect(insertedSub.payment_id).toBeNull();
    expect(insertedSub.grant_source).toBe("manual_admin");
    expect(insertedSub.offline_payment_amount_paise).toBe(49900);
    expect(insertedSub.offline_payment_reference).toBe("UTR499HDFC001");
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin.subscription.activated",
        details: expect.objectContaining({ razorpayPaymentFabricated: false }),
      })
    );
  });

  it("2. Complimentary admin grant activates with payment_id null and logs reason", async () => {
    const db = buildMockDb({
      user_profiles: () => ({
        data: { id: USER_ID, email: "ind@biz.in", full_name: "Author", account_type: "individual" },
        error: null,
      }),
      "article_subscriptions:insert": () => ({ data: { id: "sub-comp-1" }, error: null }),
    });
    mockAdminClient.mockReturnValue(db);

    const { adminUserSubscriptionActionSchema } = await import("@/lib/validation/schemas");
    expect(
      adminUserSubscriptionActionSchema.safeParse({
        action: "activate",
        activationMethod: "complimentary",
        validityDays: 180,
        reason: "no",
      }).success
    ).toBe(false);

    const { adminActivateUserSubscription } = await import("@/lib/subscriptions/admin-actions");
    const res = await adminActivateUserSubscription({
      targetUserId: USER_ID,
      adminUserId: ADMIN_ID,
      adminRole: "super_admin",
      activationMethod: "complimentary",
      validityDays: 180,
      reason: "Invited domain fellow complimentary grant",
    });

    expect(res.ok).toBe(true);
    const insertedSub = db.insertedRows.find((r) => r.table === "article_subscriptions")
      ?.row as Record<string, unknown>;
    expect(insertedSub.payment_id).toBeNull();
    expect(insertedSub.offline_payment_amount_paise ?? null).toBeNull();
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin.subscription.activated",
        details: expect.objectContaining({ activationMethod: "complimentary" }),
      })
    );
  });

  it("3. Extending active Premium preserves max(ends_at, now) anchor and updates expiry", async () => {
    const existingEnd = new Date(Date.now() + 20 * 86400_000).toISOString();
    const db = buildMockDb({
      user_profiles: () => ({ data: { id: USER_ID, email: "ext@biz.in" }, error: null }),
      "article_subscriptions:select": () => ({
        data: [
          {
            id: "sub-active-1",
            user_id: USER_ID,
            status: "active",
            starts_at: new Date().toISOString(),
            ends_at: existingEnd,
          },
        ],
        error: null,
      }),
      "article_subscriptions:update": () => ({ data: null, error: null }),
    });
    mockAdminClient.mockReturnValue(db);

    const { adminExtendUserSubscription } = await import("@/lib/subscriptions/admin-actions");
    const res = await adminExtendUserSubscription({
      targetUserId: USER_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      extensionDays: 30,
      reason: "Support goodwill extension",
    });

    expect(res.ok).toBe(true);
    const newMs = new Date(res.endsAt!).getTime();
    const expectedMs = new Date(existingEnd).getTime() + 30 * 86400_000;
    expect(Math.abs(newMs - expectedMs)).toBeLessThan(2000);
    expect(db.updatedRows[0]?.row).toMatchObject({
      status: "active",
      expired_processed_at: null,
      cancelled_at: null,
    });
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.subscription.extended" })
    );
  });

  it("4. Revoking Premium cancels active subscriptions while preserving profiles/articles/payments", async () => {
    const db = buildMockDb({
      user_profiles: () => ({ data: { id: USER_ID, email: "rev@biz.in" }, error: null }),
      "article_subscriptions:select": () => ({
        data: [{ id: "sub-rev-1", user_id: USER_ID, status: "active" }],
        error: null,
      }),
      "subscriptions:select": () => ({ data: [], error: null }),
      "article_subscriptions:update": () => ({ error: null }),
    });
    mockAdminClient.mockReturnValue(db);

    const { adminRevokeUserSubscription } = await import("@/lib/subscriptions/admin-actions");
    const res = await adminRevokeUserSubscription({
      targetUserId: USER_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      reason: "Chargeback / policy violation verified",
    });

    expect(res.ok).toBe(true);
    expect(db.deletedTables).toEqual([]);
    expect(db.updatedRows[0]?.row).toMatchObject({
      status: "cancelled",
      revoked_by: ADMIN_ID,
      revoked_reason: "Chargeback / policy violation verified",
    });
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.subscription.revoked" })
    );
  });

  it("5. Manual request supports under_review -> approved -> 409 duplicate, and proof URL blocks cross-user reads", async () => {
    let currentStatus = "pending";
    const db = buildMockDb({
      "subscription_requests:select": () => ({
        data: {
          id: REQ_ID,
          user_id: USER_ID,
          requested_account_type: "individual",
          requested_plan_code: "individual_premium_annual",
          status: currentStatus,
          user: { email: "cust@biz.in", full_name: "Cust" },
        },
        error: null,
      }),
      "subscription_requests:update": () => {
        return {
          data: {
            id: REQ_ID,
            user_id: USER_ID,
            requested_account_type: "individual",
            requested_plan_code: "individual_premium_annual",
            status: currentStatus,
          },
          error: null,
        };
      },
      "article_subscriptions:insert": () => ({ data: { id: "sub-manual-req-1" }, error: null }),
    });
    mockAdminClient.mockReturnValue(db);

    const { reviewManualSubscriptionRequest } = await import("@/lib/subscriptions/manual-requests");

    const r1 = await reviewManualSubscriptionRequest({
      requestId: REQ_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      decision: "under_review",
      reason: "Checking bank statement UTR",
      internalNotes: "Escalated to finance",
    });
    expect(r1.ok).toBe(true);
    currentStatus = "under_review";

    const r2 = await reviewManualSubscriptionRequest({
      requestId: REQ_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      decision: "approved",
      reason: "Payment confirmed in SBI statement",
    });
    expect(r2.ok).toBe(true);
    expect(r2.subscriptionId).toBe("sub-manual-req-1");
    currentStatus = "approved";

    const r3 = await reviewManualSubscriptionRequest({
      requestId: REQ_ID,
      adminUserId: ADMIN_ID,
      adminRole: "admin",
      decision: "approved",
      reason: "Retry approval",
    });
    expect(r3.ok).toBe(false);
    expect(r3.status).toBe(409);

    // Proof GET endpoint: User B cannot view User A's proof (403)
    const { GET: getProof } = await import("@/app/api/subscription-requests/proof/route");
    mockCtx.mockResolvedValue({ userId: OTHER_USER_ID, isAdmin: false, isSuperAdmin: false });
    const crossUserRes = await getProof(
      new Request(
        `http://localhost:3000/api/subscription-requests/proof?path=${encodeURIComponent(
          `${USER_ID}/payment-proof/slip.png`
        )}`
      )
    );
    expect(crossUserRes.status).toBe(403);

    // Admin can open proof (200)
    mockCtx.mockResolvedValue({ userId: ADMIN_ID, isAdmin: true, isSuperAdmin: false });
    const adminRes = await getProof(
      new Request(
        `http://localhost:3000/api/subscription-requests/proof?path=${encodeURIComponent(
          `${USER_ID}/payment-proof/slip.png`
        )}`
      )
    );
    expect(adminRes.status).toBe(200);
    const adminJson = await adminRes.json();
    expect(adminJson.signedUrl).toContain("signed-proof");
  });

  it("6. Enforces Super Admin vs ordinary Admin vs Editor RBAC on pricing settings & user subscription API", async () => {
    const db = buildMockDb({});
    mockAdminClient.mockReturnValue(db);

    const { POST: postSettings } = await import("@/app/api/admin/settings/route");
    const { POST: postUserSub } = await import("@/app/api/admin/users/[id]/subscription/route");

    // Ordinary admin blocked (403) from changing account subscription pricing/limits
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const adminSettingsRes = await postSettings(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "account_subscriptions",
          individualPremiumRupees: 299,
          businessPremiumRupees: 499,
          validityDays: 365,
          gracePeriodDays: 3,
        }),
      })
    );
    expect(adminSettingsRes.status).toBe(403);

    // Super admin succeeds (200)
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      roles: ["super_admin"],
      isAdmin: true,
      isSuperAdmin: true,
      isEditorialStaff: true,
    });
    const superSettingsRes = await postSettings(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "account_subscriptions",
          individualPremiumRupees: 299,
          businessPremiumRupees: 499,
          validityDays: 365,
          gracePeriodDays: 3,
        }),
      })
    );
    expect(superSettingsRes.status).toBe(200);

    // Editor blocked (403) from activating user subscription
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const editorSubRes = await postUserSub(
      new Request(`http://localhost:3000/api/admin/users/${USER_ID}/subscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "activate",
          activationMethod: "complimentary",
          validityDays: 365,
          reason: "Editor attempt",
        }),
      }),
      { params: Promise.resolve({ id: USER_ID }) }
    );
    expect(editorSubRes.status).toBe(403);
  });
});
