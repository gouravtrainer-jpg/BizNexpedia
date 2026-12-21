import crypto from "crypto";
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay/client";
import { evaluateSubscriptionLifecycle } from "@/lib/subscriptions/expiry-processor";

describe("Razorpay Signature Verification, Webhook Idempotency & Subscription Expiry", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("verifies valid Razorpay payment HMAC-SHA256 signature and rejects tampered or non-hex signatures", () => {
    const secret = "rzp_test_secret_123456";
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";

    const validSig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: validSig,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId: "pay_TAMPERED",
        signature: validSig,
        secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: "z".repeat(64),
        secret,
      })
    ).toBe(false);
  });

  it("verifies valid Razorpay webhook signature and rejects modified raw body", () => {
    const webhookSecret = "whsec_test_999";
    const rawBody = JSON.stringify({ event: "payment.captured", payload: { id: "pay_1" } });

    const validSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    expect(
      verifyRazorpayWebhookSignature({ rawBody, signature: validSig, webhookSecret })
    ).toBe(true);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: rawBody + " ",
        signature: validSig,
        webhookSecret,
      })
    ).toBe(false);
  });

  it("distinguishes already_processed duplicates, in_progress concurrency, failed retries, and DB claim errors", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_test_secret";

    const rpcMock = vi.fn();
    const webhookUpdateMock = vi.fn(() => ({ eq: async () => ({ error: null }) }));

    vi.doMock("@/lib/supabase/admin", () => ({
      createAdminClient: () => ({
        rpc: rpcMock,
        from: () => ({
          update: webhookUpdateMock,
        }),
      }),
    }));

    const { POST } = await import("@/app/api/webhooks/razorpay/route");
    const body = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_123", order_id: "order_123" } } },
    });
    const sig = crypto
      .createHmac("sha256", "whsec_test_secret")
      .update(body)
      .digest("hex");

    // 1. Previously completed event -> 200 duplicate: true
    rpcMock.mockResolvedValueOnce({ data: "already_processed", error: null });
    const dupRes = await POST(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-signature": sig,
          "x-razorpay-event-id": "evt_dup_1",
        },
        body,
      })
    );
    expect(dupRes.status).toBe(200);
    expect(await dupRes.json()).toEqual({ ok: true, duplicate: true });

    // 2. Concurrent active processing -> 409 so Razorpay does not treat as completed
    rpcMock.mockResolvedValueOnce({ data: "in_progress", error: null });
    const busyRes = await POST(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-signature": sig,
          "x-razorpay-event-id": "evt_busy_1",
        },
        body,
      })
    );
    expect(busyRes.status).toBe(409);

    // 3. Reclaimed after prior failure -> processes settlement RPC & marks processed
    rpcMock.mockResolvedValueOnce({ data: "reclaimed", error: null });
    rpcMock.mockResolvedValueOnce({ data: { status: "captured" }, error: null });
    const retryRes = await POST(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-signature": sig,
          "x-razorpay-event-id": "evt_retry_1",
        },
        body,
      })
    );
    expect(retryRes.status).toBe(200);
    expect(await retryRes.json()).toEqual({ ok: true, retried: true });
    expect(webhookUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ processing_status: "processed", processing_error: null })
    );

    // 4. Transient DB claim failure -> 500 so Razorpay retries
    rpcMock.mockResolvedValueOnce({ data: null, error: { code: "08006", message: "connection failure" } });
    const errRes = await POST(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "x-razorpay-signature": sig,
          "x-razorpay-event-id": "evt_err_1",
        },
        body,
      })
    );
    expect(errRes.status).toBe(500);
  });

  it("transitions active -> expiring -> expired and triggers unpublish after grace period", () => {
    const rules = {
      reminderDaysBeforeExpiry: [30, 7, 1],
      gracePeriodDays: 7,
      autoUnpublishOnExpiry: true,
    };

    const tenDaysOut = new Date("2026-06-10T00:00:00Z");
    const endsAt = "2026-06-20T00:00:00Z";
    const expiringOutcome = evaluateSubscriptionLifecycle(
      { status: "active", endsAt, lastReminderSentAt: null },
      tenDaysOut,
      rules
    );
    expect(expiringOutcome.nextStatus).toBe("expiring");
    expect(expiringOutcome.shouldSendReminder).toBe(true);
    expect(expiringOutcome.shouldUnpublishProfile).toBe(false);

    const pastGrace = new Date("2026-06-28T01:00:00Z");
    const expiredOutcome = evaluateSubscriptionLifecycle(
      { status: "expiring", endsAt, lastReminderSentAt: "2026-06-19T00:00:00Z" },
      pastGrace,
      rules
    );
    expect(expiredOutcome.nextStatus).toBe("expired");
    expect(expiredOutcome.shouldUnpublishProfile).toBe(true);
  });
});
