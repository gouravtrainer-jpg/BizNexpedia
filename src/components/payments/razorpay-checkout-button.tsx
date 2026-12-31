"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInrFromPaise } from "@/lib/india/constants";

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RazorpayCheckoutButton({
  mode = "profile",
  accountType,
  profileId,
  profileName,
  planLabel,
  amountPaise,
  userEmail,
  userName,
  userPhone,
  buttonLabel,
}: {
  mode?: "profile" | "article_subscription";
  accountType?: "individual" | "business";
  profileId?: string;
  profileName?: string;
  planLabel?: string;
  amountPaise: number;
  userEmail: string;
  userName: string;
  userPhone?: string;
  buttonLabel?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function startCheckout() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const isArticleSub = mode === "article_subscription";
      if (!isArticleSub && !profileId) {
        setError("Profile ID is required for profile plan checkout.");
        return;
      }

      const orderEndpoint = isArticleSub
        ? "/api/articles/subscriptions/create-order"
        : "/api/payments/create-order";

      const res = await fetch(orderEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: isArticleSub
          ? JSON.stringify({
              ...(accountType ? { accountType } : {}),
              ...(profileId ? { profileId } : {}),
            })
          : JSON.stringify({ profileId }),
      });
      const orderData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(orderData.error || "Unable to create payment order.");
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError("Failed to load Razorpay Checkout SDK.");
        return;
      }

      const resolvedDescription = isArticleSub
        ? `${orderData.planLabel || planLabel || "BizNexpedia Premium (Annual)"}${
            profileName ? ` — ${profileName}` : ""
          }`
        : `${orderData.planLabel || planLabel || "Profile Plan"} — ${profileName || "Profile Plan"}`;
      const cleanPhone = (userPhone ?? "").replace(/\s+/g, "").trim();

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || "INR",
        name: "BizNexpedia",
        description: resolvedDescription,
        order_id: orderData.orderId,
        prefill: {
          name: userName,
          email: userEmail,
          ...(cleanPhone ? { contact: cleanPhone } : {}),
        },
        theme: { color: "#0B1F3A" },
        modal: {
          ondismiss: () => {
            setLoading(false);
            setNotice("Checkout dismissed — no payment was charged.");
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyEndpoint = isArticleSub
            ? "/api/articles/subscriptions/verify"
            : "/api/payments/verify";
          const verifyRes = await fetch(verifyEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              isArticleSub
                ? { ...response, ...(profileId ? { profileId } : {}) }
                : { profileId, ...response }
            ),
          });
          if (verifyRes.status === 202) {
            const pendingJson = await verifyRes.json().catch(() => ({}));
            setNotice(
              pendingJson.message ||
                "Payment authorized and awaiting confirmation from Razorpay."
            );
            router.push(
              `/dashboard/billing?payment=processing&order_id=${encodeURIComponent(
                response.razorpay_order_id
              )}`
            );
            router.refresh();
            return;
          }
          if (verifyRes.ok) {
            const typeParam = isArticleSub ? "article" : "profile";
            router.push(
              `/dashboard/billing?payment=success&type=${typeParam}&order_id=${encodeURIComponent(
                response.razorpay_order_id
              )}`
            );
            router.refresh();
          } else {
            const errJson = await verifyRes.json().catch(() => ({}));
            const msg = errJson.error || "Signature verification failed.";
            setError(msg);
            if (window.location.pathname === "/dashboard/billing") {
              router.replace(
                `/dashboard/billing?payment=failed&reason=${encodeURIComponent(msg)}`
              );
            }
          }
        },
      });
      rzp.on?.("payment.failed", async (payload) => {
        const msg =
          payload?.error?.description ||
          payload?.error?.reason ||
          "Payment failed or was declined.";
        const failedOrderId = payload?.error?.metadata?.order_id || orderData.orderId;
        const failedPaymentId = payload?.error?.metadata?.payment_id;
        if (failedOrderId) {
          await fetch("/api/payments/failure", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              scope: isArticleSub ? "account" : "profile",
              orderId: failedOrderId,
              ...(failedPaymentId ? { paymentId: failedPaymentId } : {}),
              reason: msg,
            }),
          }).catch(() => null);
        }
        setError(msg);
        if (window.location.pathname === "/dashboard/billing") {
          router.replace(
            `/dashboard/billing?payment=failed&reason=${encodeURIComponent(msg)}`
          );
          router.refresh();
        }
      });
      rzp.open();
    } catch {
      setError("Network error initializing payment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="royal"
        size="sm"
        onClick={startCheckout}
        disabled={loading}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CreditCard className="h-4 w-4" />
        )}
        {buttonLabel || `Pay ${formatInrFromPaise(amountPaise)} (INR)`}
      </Button>
      {notice && <p className="text-xs text-amber-700">{notice}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-[11px] leading-relaxed text-slate-500">
        365-day annual digital plan (INR, no auto-renewal). Activates upon confirmed Razorpay capture.{" "}
        <Link href="/refund-policy" className="text-royal-600 hover:underline">
          Refund Policy
        </Link>{" "}
        ·{" "}
        <Link href="/cancellation-policy" className="text-royal-600 hover:underline">
          Cancellation Policy
        </Link>{" "}
        ·{" "}
        <Link href="/terms" className="text-royal-600 hover:underline">
          Terms
        </Link>
      </p>
    </div>
  );
}
