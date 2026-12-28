"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInrFromPaise } from "@/lib/india/constants";

export function AdminPaymentActions({
  scope,
  paymentId,
  status,
  amountPaise,
  alreadyRefundedPaise = 0,
  hasOrderId,
  hasPaymentId,
  hasCredentials,
}: {
  scope: "profile" | "account";
  paymentId: string;
  status: string;
  amountPaise: number;
  alreadyRefundedPaise?: number;
  hasOrderId: boolean;
  hasPaymentId: boolean;
  hasCredentials: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"reconcile" | "refund" | null>(null);
  const [showRefundForm, setShowRefundForm] = useState(false);
  const remainingPaise = Math.max(0, amountPaise - alreadyRefundedPaise);
  const [refundRupees, setRefundRupees] = useState(
    (remainingPaise / 100).toFixed(remainingPaise % 100 === 0 ? 0 : 2)
  );
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const canReconcile =
    hasOrderId && (status === "created" || status === "pending" || status === "failed");
  const canRefund = status === "paid" && hasPaymentId && remainingPaise > 0;

  async function handleReconcile() {
    setBusy("reconcile");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, paymentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || "Order verification failed." });
        return;
      }
      setFeedback({
        ok: true,
        text: data.note || `Gateway state synced (${data.status || "checked"}).`,
      });
      router.refresh();
    } catch {
      setFeedback({ ok: false, text: "Network error communicating with server." });
    } finally {
      setBusy(null);
    }
  }

  async function handleRefund(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 4) {
      setFeedback({ ok: false, text: "Enter a refund reason (minimum 4 characters)." });
      return;
    }

    const rupeesNum = Number(refundRupees);
    if (!Number.isFinite(rupeesNum) || rupeesNum <= 0) {
      setFeedback({ ok: false, text: "Enter a valid positive refund amount." });
      return;
    }
    const requestedPaise = Math.round(rupeesNum * 100);
    if (requestedPaise > remainingPaise) {
      setFeedback({
        ok: false,
        text: `Refund exceeds remaining refundable balance (${formatInrFromPaise(remainingPaise, true)}).`,
      });
      return;
    }

    setBusy("refund");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          paymentId,
          amountPaise: requestedPaise,
          reason: reason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || "Refund request failed." });
        return;
      }
      setFeedback({
        ok: true,
        text: `Refund ${data.refundId || "initiated"} (${formatInrFromPaise(data.refundedPaise ?? requestedPaise, true)}).`,
      });
      setShowRefundForm(false);
      router.refresh();
    } catch {
      setFeedback({ ok: false, text: "Network error communicating with server." });
    } finally {
      setBusy(null);
    }
  }

  if (!canReconcile && !canRefund) {
    return <span className="text-xs text-slate-400">—</span>;
  }

  return (
    <div className="space-y-1.5 text-right">
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {canReconcile && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || !hasCredentials}
            onClick={() => void handleReconcile()}
            className="h-7 px-2 text-xs"
            title={
              hasCredentials
                ? "Verify live order payment status directly from Razorpay"
                : "Configure Razorpay keys on server to enable verification"
            }
          >
            {busy === "reconcile" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            Verify Order
          </Button>
        )}

        {canRefund && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || !hasCredentials}
            onClick={() => setShowRefundForm((v) => !v)}
            className="h-7 border-red-200 px-2 text-xs text-red-700 hover:bg-red-50"
            title={
              hasCredentials
                ? "Initiate a Razorpay refund"
                : "Configure Razorpay keys on server to enable refunds"
            }
          >
            <RotateCcw className="h-3 w-3" />
            {showRefundForm ? "Cancel Refund" : "Issue Refund"}
          </Button>
        )}
      </div>

      {showRefundForm && (
        <form
          onSubmit={handleRefund}
          className="mt-2 space-y-2 rounded-md border border-red-200 bg-red-50/70 p-2.5 text-left"
        >
          <div className="grid gap-1.5">
            <Input
              type="number"
              step="0.01"
              min="1"
              max={(remainingPaise / 100).toFixed(2)}
              value={refundRupees}
              onChange={(e) => setRefundRupees(e.target.value)}
              placeholder="Amount (INR)"
              className="h-7 bg-white text-xs"
            />
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Refund reason * (min 4 chars)"
              className="h-7 bg-white text-xs"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            variant="destructive"
            disabled={busy === "refund"}
            className="h-7 w-full text-xs"
          >
            {busy === "refund" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              "Confirm Razorpay Refund"
            )}
          </Button>
        </form>
      )}

      {feedback && (
        <p className={`text-[11px] ${feedback.ok ? "text-emerald-700" : "text-red-600"}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}
