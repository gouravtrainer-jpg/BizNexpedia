"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ManualPaymentInstructions } from "@/types/database";

export function ManualPaymentSettingsPanel({
  initialInstructions,
  paymentMode,
  manualEnabled = true,
}: {
  initialInstructions: ManualPaymentInstructions;
  paymentMode: "manual" | "razorpay" | "both";
  manualEnabled?: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialInstructions.enabled);
  const [beneficiaryName, setBeneficiaryName] = useState(initialInstructions.beneficiary_name);
  const [upiId, setUpiId] = useState(initialInstructions.upi_id);
  const [bankName, setBankName] = useState(initialInstructions.bank_name);
  const [accountNumber, setAccountNumber] = useState(initialInstructions.account_number);
  const [ifscCode, setIfscCode] = useState(initialInstructions.ifsc_code);
  const [instructionsNote, setInstructionsNote] = useState(initialInstructions.instructions_note);
  const [supportContact, setSupportContact] = useState(initialInstructions.support_contact);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual_payment_instructions",
          enabled,
          beneficiaryName,
          upiId,
          bankName,
          accountNumber,
          ifscCode,
          instructionsNote,
          supportContact,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to save manual payment instructions.");
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("Network error saving manual payment instructions.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
        Current server <code className="font-mono font-semibold">PAYMENT_MODE</code>:{" "}
        <strong className="uppercase text-navy-900">{paymentMode}</strong> · Manual payment toggle:{" "}
        <strong className="text-navy-900">{manualEnabled ? "Enabled" : "Disabled"}</strong>.{" "}
        {paymentMode === "manual"
          ? "Razorpay online checkout is hidden across the site; users submit manual payment requests for administrator verification."
          : paymentMode === "both"
          ? "Dual payment mode is active; manual instructions appear when Manual Payment is enabled."
          : "Razorpay checkout is active; manual payment instructions are shown only when Manual Payment is enabled."}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saved && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Manual payment instructions saved securely.</span>
        </div>
      )}

      <label className="flex items-center gap-2 text-sm font-medium text-navy-900">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300"
        />
        Display configured manual UPI / bank payment instructions on Billing page
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mp-beneficiary">Beneficiary / Account Holder Name</Label>
          <Input
            id="mp-beneficiary"
            value={beneficiaryName}
            onChange={(e) => setBeneficiaryName(e.target.value)}
            placeholder="Registered business or owner name"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-upi">Official UPI ID (Optional)</Label>
          <Input
            id="mp-upi"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="Leave empty if not using UPI yet"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="mp-bank">Bank Name</Label>
          <Input
            id="mp-bank"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="Bank name"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-acct">Account Number</Label>
          <Input
            id="mp-acct"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="Bank account number"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-ifsc">IFSC Code</Label>
          <Input
            id="mp-ifsc"
            value={ifscCode}
            onChange={(e) => setIfscCode(e.target.value)}
            placeholder="IFSC code"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mp-support">Billing Support Email / Phone</Label>
          <Input
            id="mp-support"
            value={supportContact}
            onChange={(e) => setSupportContact(e.target.value)}
            placeholder="e.g., hello@biznexpedia.com"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-note">Transfer Instructions / Verification SLA Note</Label>
          <Textarea
            id="mp-note"
            rows={2}
            value={instructionsNote}
            onChange={(e) => setInstructionsNote(e.target.value)}
            placeholder="Explain how users should pay offline and submit UTR reference for verification."
          />
        </div>
      </div>

      <Button type="submit" variant="royal" disabled={saving}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save Manual Payment Settings
      </Button>
    </form>
  );
}
