"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface AdminUserSubscriptionControlsProps {
  userId: string;
  accountType: "individual" | "business";
  isPremiumActive: boolean;
  hasAnySubscription: boolean;
  defaultAmountRupees: number;
  defaultValidityDays: number;
}

export function AdminUserSubscriptionControls({
  userId,
  accountType,
  isPremiumActive,
  hasAnySubscription,
  defaultAmountRupees,
  defaultValidityDays,
}: AdminUserSubscriptionControlsProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<"activate" | "extend" | "revoke">(
    isPremiumActive ? "extend" : "activate"
  );
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  // Activate form state
  const [activationMethod, setActivationMethod] = React.useState<
    "offline_payment" | "complimentary" | "manual_other"
  >("offline_payment");
  const [startDate, setStartDate] = React.useState<string>("");
  const [validityDays, setValidityDays] = React.useState<string>(String(defaultValidityDays));
  const [paymentAmountRupees, setPaymentAmountRupees] = React.useState<string>(
    String(defaultAmountRupees)
  );
  const [transactionRef, setTransactionRef] = React.useState<string>("");
  const [paymentDate, setPaymentDate] = React.useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [activateReason, setActivateReason] = React.useState<string>("");

  // Extend form state
  const [extensionDays, setExtensionDays] = React.useState<string>("90");
  const [extendReason, setExtendReason] = React.useState<string>("");

  // Revoke form state
  const [revokeReason, setRevokeReason] = React.useState<string>("");
  const [confirmStep, setConfirmStep] = React.useState(false);

  async function submitAction(payload: Record<string, unknown>, successMessage: string) {
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(`/api/admin/users/${userId}/subscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to update user subscription.");
        return;
      }

      setSuccess(successMessage);
      setConfirmStep(false);
      router.refresh();
    } catch {
      setError("Network error while communicating with admin subscription API.");
    } finally {
      setLoading(false);
    }
  }

  function handleActivateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedDays = Number.parseInt(validityDays, 10);
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      setError("Validity days must be between 1 and 3650.");
      return;
    }

    const payload: Record<string, unknown> = {
      action: "activate",
      activationMethod,
      validityDays: parsedDays,
      reason: activateReason.trim(),
      ...(startDate.trim() ? { startDate: startDate.trim() } : {}),
    };

    if (activationMethod === "offline_payment") {
      const amount = Number.parseFloat(paymentAmountRupees);
      if (!Number.isFinite(amount) || amount <= 0) {
        setError("Enter a valid verified offline payment amount in INR.");
        return;
      }
      if (transactionRef.trim().length < 3) {
        setError("Enter a valid UTR / transaction reference for verified offline payment.");
        return;
      }
      payload.paymentAmountRupees = amount;
      payload.transactionRef = transactionRef.trim();
      if (paymentDate.trim()) payload.paymentDate = paymentDate.trim();
    }

    void submitAction(
      payload,
      `${accountType === "business" ? "Business" : "Individual"} Premium activated manually.`
    );
  }

  function handleExtendSubmit(e: React.FormEvent) {
    e.preventDefault();
    const days = Number.parseInt(extensionDays, 10);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      setError("Extension days must be between 1 and 3650.");
      return;
    }

    void submitAction(
      {
        action: "extend",
        extensionDays: days,
        reason: extendReason.trim(),
      },
      `Subscription extended by ${days} day(s).`
    );
  }

  function handleRevokeConfirm() {
    if (revokeReason.trim().length < 5) {
      setError("Provide a mandatory revocation reason (minimum 5 characters).");
      return;
    }

    void submitAction(
      {
        action: "revoke",
        reason: revokeReason.trim(),
        confirmed: true,
      },
      "Subscription revoked immediately and entitlement reverted to Free."
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <Button
          type="button"
          size="sm"
          variant={activeTab === "activate" ? "royal" : "outline"}
          onClick={() => {
            setActiveTab("activate");
            setError(null);
            setSuccess(null);
            setConfirmStep(false);
          }}
        >
          Activate Manually
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeTab === "extend" ? "royal" : "outline"}
          disabled={!hasAnySubscription}
          onClick={() => {
            setActiveTab("extend");
            setError(null);
            setSuccess(null);
            setConfirmStep(false);
          }}
        >
          Extend Validity
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeTab === "revoke" ? "destructive" : "outline"}
          disabled={!isPremiumActive}
          onClick={() => {
            setActiveTab("revoke");
            setError(null);
            setSuccess(null);
          }}
        >
          Revoke Premium
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {success}
        </div>
      )}

      {activeTab === "activate" && (
        <form onSubmit={handleActivateSubmit} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Activation Source
              </label>
              <select
                value={activationMethod}
                onChange={(e) =>
                  setActivationMethod(
                    e.target.value as "offline_payment" | "complimentary" | "manual_other"
                  )
                }
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="offline_payment">Verified Offline Payment (UPI / Bank)</option>
                <option value="complimentary">Complimentary / Admin Grant (No Payment)</option>
                <option value="manual_other">Authorized Manual Approval</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Validity Duration (Days)
              </label>
              <Input
                type="number"
                min={1}
                max={3650}
                value={validityDays}
                onChange={(e) => setValidityDays(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Custom Start Date (Optional)
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
          </div>

          {activationMethod === "offline_payment" && (
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Verified Amount (INR) *
                </label>
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  value={paymentAmountRupees}
                  onChange={(e) => setPaymentAmountRupees(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  UTR / Bank / UPI Reference *
                </label>
                <Input
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g. UTR1234567890"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Payment Date
                </label>
                <Input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
            </div>
          )}

          {activationMethod === "complimentary" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Complimentary grants activate Premium directly with{" "}
              <code className="font-mono">payment_id = null</code> so no synthetic Razorpay
              transaction record is created.
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Admin Justification / Audit Reason *
            </label>
            <Textarea
              rows={2}
              value={activateReason}
              onChange={(e) => setActivateReason(e.target.value)}
              placeholder="Explain why this subscription is being manually activated..."
              required
            />
          </div>

          <Button type="submit" disabled={loading}>
            {loading
              ? "Applying Activation..."
              : `Activate ${accountType === "business" ? "Business" : "Individual"} Premium`}
          </Button>
        </form>
      )}

      {activeTab === "extend" && (
        <form onSubmit={handleExtendSubmit} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {[30, 90, 180, 365].map((preset) => (
              <Button
                key={preset}
                type="button"
                size="sm"
                variant={extensionDays === String(preset) ? "royal" : "outline"}
                onClick={() => setExtensionDays(String(preset))}
              >
                +{preset} days
              </Button>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Extension Days *
              </label>
              <Input
                type="number"
                min={1}
                max={3650}
                value={extensionDays}
                onChange={(e) => setExtensionDays(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Extension Reason *
              </label>
              <Input
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                placeholder="e.g. Service goodwill extension / manual renewal"
                required
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Extension anchors from{" "}
            <code className="font-mono">max(current ends_at, now)</code> so active remaining days
            are preserved.
          </p>

          <Button type="submit" disabled={loading}>
            {loading ? "Extending..." : `Extend by ${extensionDays || 0} Day(s)`}
          </Button>
        </form>
      )}

      {activeTab === "revoke" && (
        <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/60 p-4">
          <p className="text-xs font-medium text-red-900">
            Revoking sets active subscriptions to <code className="font-mono">cancelled</code>{" "}
            immediately and reverts entitlements to Free. Existing published profiles, articles, and
            payment ledger rows are preserved.
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-red-900">
              Mandatory Revocation Reason *
            </label>
            <Textarea
              rows={2}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Provide a clear reason (minimum 5 characters)..."
            />
          </div>

          {!confirmStep ? (
            <Button
              type="button"
              variant="destructive"
              disabled={loading || revokeReason.trim().length < 5}
              onClick={() => setConfirmStep(true)}
            >
              Review &amp; Revoke Premium
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-red-300 bg-white p-3">
              <span className="text-xs font-semibold text-red-800">
                Confirm immediate revocation for this user?
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={loading}
                onClick={handleRevokeConfirm}
              >
                {loading ? "Revoking..." : "Confirm Revoke"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => setConfirmStep(false)}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
