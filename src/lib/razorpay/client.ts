import crypto from "crypto";
import Razorpay from "razorpay";
import type { PaymentGatewayMode } from "@/types/database";

export type PaymentMode = PaymentGatewayMode;

function normalizeKeyCandidate(raw?: string | null): string {
  const key = raw?.trim() ?? "";
  if (!key || key.includes("your_key_id") || key.includes("placeholder")) {
    return "";
  }
  return key;
}

export function doRazorpayKeyIdsMatch(): boolean {
  const serverKey = normalizeKeyCandidate(process.env.RAZORPAY_KEY_ID);
  const publicKey = normalizeKeyCandidate(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID);
  if (serverKey && publicKey) {
    return serverKey === publicKey;
  }
  return true;
}

export function getRazorpayKeyId(): string {
  if (!doRazorpayKeyIdsMatch()) {
    return "";
  }
  return (
    normalizeKeyCandidate(process.env.RAZORPAY_KEY_ID) ||
    normalizeKeyCandidate(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID) ||
    ""
  );
}

export function getRazorpayKeyMode(): "test" | "live" | "unconfigured" {
  if (!doRazorpayKeyIdsMatch()) return "unconfigured";
  const keyId = getRazorpayKeyId();
  if (!keyId || !hasRazorpayCredentials()) return "unconfigured";
  if (keyId.startsWith("rzp_live_")) return "live";
  return "test";
}

export function hasRazorpayCredentials(): boolean {
  if (!doRazorpayKeyIdsMatch()) return false;
  const keyId = getRazorpayKeyId();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  return Boolean(
    keyId &&
      secret &&
      !secret.includes("your_razorpay") &&
      !secret.includes("placeholder")
  );
}

export function hasRazorpayWebhookSecret(): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";
  return Boolean(secret && !secret.includes("your_webhook") && !secret.includes("placeholder"));
}

export function getConfiguredPaymentMode(): PaymentMode {
  const explicit = process.env.PAYMENT_MODE?.trim().toLowerCase();
  if (explicit === "manual") return "manual";
  if (explicit === "razorpay") return "razorpay";
  if (explicit === "both") return "both";
  return hasRazorpayCredentials() ? "razorpay" : "manual";
}

export function isManualPaymentMode(): boolean {
  return getConfiguredPaymentMode() === "manual" || !hasRazorpayCredentials();
}

export function isRazorpayConfigured(): boolean {
  if (getConfiguredPaymentMode() === "manual") {
    return false;
  }
  return hasRazorpayCredentials();
}

export function getRazorpayInstance(): Razorpay {
  const keyId = getRazorpayKeyId();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  if (!keyId || !secret) {
    throw new Error("Razorpay keys are not configured on the server.");
  }
  return new Razorpay({
    key_id: keyId,
    key_secret: secret,
  });
}

function safeCompareHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) {
    return false;
  }
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret?: string;
}): boolean {
  const secret = params.secret ?? process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");

  return safeCompareHex(expected, params.signature);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signature: string;
  webhookSecret?: string;
}): boolean {
  const secret = params.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !params.signature) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(params.rawBody)
    .digest("hex");

  return safeCompareHex(expected, params.signature);
}
