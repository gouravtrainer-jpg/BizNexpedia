import crypto from "crypto";
import Razorpay from "razorpay";

export type PaymentMode = "manual" | "razorpay";

export function hasRazorpayCredentials(): boolean {
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  return Boolean(
    keyId &&
      secret &&
      !keyId.includes("your_key_id") &&
      !secret.includes("your_razorpay")
  );
}

export function hasRazorpayWebhookSecret(): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  return Boolean(secret && !secret.includes("your_webhook"));
}

export function getConfiguredPaymentMode(): PaymentMode {
  const explicit = process.env.PAYMENT_MODE?.trim().toLowerCase();
  if (explicit === "manual") return "manual";
  if (explicit === "razorpay") return "razorpay";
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
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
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
