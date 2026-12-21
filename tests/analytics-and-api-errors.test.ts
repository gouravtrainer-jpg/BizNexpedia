import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateAdminClient,
  mockCheckRateLimit,
  mockGetCurrentUserContext,
  mockVerifyWebhookSig,
} = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockGetCurrentUserContext: vi.fn(),
  mockVerifyWebhookSig: vi.fn(() => true),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mockCreateAdminClient,
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: mockGetCurrentUserContext,
}));

vi.mock("@/lib/razorpay/client", () => ({
  verifyRazorpayWebhookSignature: mockVerifyWebhookSig,
}));

import { POST as trackPost } from "@/app/api/analytics/track/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { POST as cronPost } from "@/app/api/cron/subscriptions/route";
import { POST as verificationPost } from "@/app/api/verification/route";

describe("Phase 8 — Analytics API & Safe Admin Config Error Handling", () => {
  const validProfileId = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    process.env.CRON_SECRET = "cron_super_secret_token_32chars_minimum";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 59, retryAfterSeconds: 60 });
    mockGetCurrentUserContext.mockResolvedValue({
      userId: "550e8400-e29b-41d4-a716-446655440001",
      email: "user@example.test",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });
  });

  it("records a valid analytics event cleanly and returns 404 when profile is missing", async () => {
    const rpcMock = vi
      .fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null });
    mockCreateAdminClient.mockReturnValue({ rpc: rpcMock });

    const okRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });

    const notFoundRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "contact_click" }),
      })
    );
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.json()).toEqual({ ok: false, error: "Profile not found." });
  });

  it("returns controlled 503 without leaking env names when server credentials are missing", async () => {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.");
    });

    const res = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );

    expect(res.status).toBe(503);
    const bodyText = await res.text();
    expect(bodyText).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(JSON.parse(bodyText)).toEqual({
      ok: false,
      error: "Analytics service is unavailable.",
    });

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const unconfiguredRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );
    expect(unconfiguredRes.status).toBe(503);
  });

  it("rejects malformed JSON, invalid schema bodies, and rate-limited analytics requests", async () => {
    const badJsonRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    const invalidBodyRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: "not-a-uuid", eventType: "evil" }),
      })
    );
    expect(invalidBodyRes.status).toBe(400);

    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSeconds: 30 });
    const rlRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );
    expect(rlRes.status).toBe(429);
  });

  it("handles database RPC failures and unexpected exceptions safely without leaking details", async () => {
    mockCreateAdminClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "42P01", message: 'relation "internal_secret_tbl" does not exist' },
      }),
    });

    const dbErrRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );
    expect(dbErrRes.status).toBe(500);
    const dbErrText = await dbErrRes.text();
    expect(dbErrText).not.toContain("internal_secret_tbl");
    expect(JSON.parse(dbErrText)).toEqual({
      ok: false,
      error: "Unable to record analytics event.",
    });

    mockCreateAdminClient.mockReturnValue({
      rpc: vi.fn().mockRejectedValue(new Error("ECONNRESET secret-host:5432")),
    });
    const excRes = await trackPost(
      new Request("http://localhost/api/analytics/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: validProfileId, eventType: "view" }),
      })
    );
    expect(excRes.status).toBe(500);
    const excText = await excRes.text();
    expect(excText).not.toContain("secret-host");
  });

  it("returns controlled 503 on webhooks, cron, and verification when admin client is unavailable", async () => {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.");
    });

    const payload = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1" } } } });
    const sig = crypto.createHmac("sha256", "test_secret").update(payload).digest("hex");
    const whRes = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1" },
        body: payload,
      })
    );
    expect(whRes.status).toBe(503);
    expect(await whRes.text()).not.toContain("SUPABASE_SERVICE_ROLE_KEY");

    const cronRes = await cronPost(
      new Request("http://localhost/api/cron/subscriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      })
    );
    expect(cronRes.status).toBe(503);

    const verRes = await verificationPost(
      new Request("http://localhost/api/verification", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          profileId: validProfileId,
          applicantStatement: "Registered Indian enterprise verification statement.",
          officialRegistrationNumber: "CIN12345",
          documents: [
            {
              fileName: "cert.pdf",
              storageBucket: "verification-documents",
              storagePath: `550e8400-e29b-41d4-a716-446655440001/${validProfileId}/verification/cert.pdf`,
              documentType: "incorporation_certificate",
              mimeType: "application/pdf",
              fileSizeBytes: 2048,
            },
          ],
        }),
      })
    );
    expect(verRes.status).toBe(503);
    expect(await verRes.text()).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
});
