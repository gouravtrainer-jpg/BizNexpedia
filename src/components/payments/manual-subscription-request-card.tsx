"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileUp,
  Info,
  Loader2,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type {
  AccountType,
  ManualPaymentInstructions,
  SubscriptionRequestRecord,
} from "@/types/database";

function hasConfiguredDetails(cfg?: ManualPaymentInstructions | null): boolean {
  if (!cfg || !cfg.enabled) return false;
  return Boolean(
    cfg.upi_id?.trim() ||
      (cfg.bank_name?.trim() && cfg.account_number?.trim() && cfg.ifsc_code?.trim()) ||
      cfg.instructions_note?.trim()
  );
}

export function ManualSubscriptionRequestCard({
  defaultAccountType,
  individualPricePaise,
  businessPricePaise,
  isPremiumActive,
  existingRequests,
  paymentInstructions,
  supportEmail = "hello@biznexpedia.com",
  paymentMode = "manual",
  manualEnabled = true,
}: {
  defaultAccountType: AccountType;
  individualPricePaise: number;
  businessPricePaise: number;
  isPremiumActive: boolean;
  existingRequests: SubscriptionRequestRecord[];
  paymentInstructions?: ManualPaymentInstructions | null;
  supportEmail?: string;
  paymentMode?: "manual" | "razorpay" | "both";
  manualEnabled?: boolean;
}) {
  const router = useRouter();
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPlan, setSelectedPlan] = useState<AccountType>(defaultAccountType);
  const planPricePaise =
    selectedPlan === "business" ? businessPricePaise : individualPricePaise;

  const [paymentMethod, setPaymentMethod] = useState("UPI / Bank Transfer");
  const [transactionReference, setTransactionReference] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [paymentAmountRupees, setPaymentAmountRupees] = useState(
    String(Math.round(planPricePaise / 100))
  );
  const [amountTouched, setAmountTouched] = useState(false);
  const [proofStoragePath, setProofStoragePath] = useState("");
  const [proofFileName, setProofFileName] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  const openReq = existingRequests.find(
    (r) => r.status === "pending" || r.status === "under_review"
  );
  const moreInfoReq = !openReq
    ? existingRequests.find((r) => r.status === "more_info_required")
    : undefined;
  const instructionsConfigured = hasConfiguredDetails(paymentInstructions);

  function handlePlanChange(nextPlan: AccountType) {
    setSelectedPlan(nextPlan);
    if (!amountTouched) {
      const nextPaise = nextPlan === "business" ? businessPricePaise : individualPricePaise;
      setPaymentAmountRupees(String(Math.round(nextPaise / 100)));
    }
  }

  async function handleProofUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/subscription-requests/proof", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to upload payment proof.");
        return;
      }
      setProofStoragePath(data.storagePath || "");
      setProofFileName(data.fileName || file.name);
    } catch {
      setError("Network error uploading payment proof.");
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSubmittedOk(false);
    try {
      const parsedAmount = paymentAmountRupees.trim()
        ? Math.max(0, Number(paymentAmountRupees))
        : null;

      const res = await fetch("/api/subscription-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: selectedPlan,
          paymentMethod,
          transactionReference,
          paymentAmountRupees: parsedAmount,
          paymentDate: paymentDate || null,
          proofStoragePath,
          note,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to submit Premium activation request.");
        return;
      }
      setSubmittedOk(true);
      setTransactionReference("");
      setPaymentDate("");
      setProofStoragePath("");
      setProofFileName("");
      setNote("");
      router.refresh();
    } catch {
      setError("Network error submitting Premium activation request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="manual-payment">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              {paymentMode === "manual"
                ? "Manual UPI / Bank Transfer & Activation Request"
                : "Option B: Pay Manually — UPI / Bank Transfer"}
            </CardTitle>
            <CardDescription>
              Submit offline UPI or bank transfer details and optional screenshot proof for administrator verification. Premium activates only after an authorized administrator verifies your payment against actual bank/UPI records.
            </CardDescription>
          </div>
          {paymentMode === "manual" && <Badge variant="royal">Manual Payment Mode</Badge>}
          {paymentMode === "both" && manualEnabled && (
            <Badge variant="outline">Offline Transfer Option</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Manual Payment Instructions (Strictly Admin-Configured — Zero Invented Credentials) */}
        {!isPremiumActive && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              {instructionsConfigured ? (
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="space-y-2">
                <p className="font-semibold text-navy-900">
                  {instructionsConfigured
                    ? "Official Manual Payment Instructions"
                    : "Contact Support for Offline Payment Details"}
                </p>

                {instructionsConfigured && paymentInstructions ? (
                  <div className="grid gap-2 text-slate-700 sm:grid-cols-2">
                    {paymentInstructions.beneficiary_name && (
                      <p>
                        <span className="font-semibold">Beneficiary:</span>{" "}
                        {paymentInstructions.beneficiary_name}
                      </p>
                    )}
                    {paymentInstructions.upi_id && (
                      <p>
                        <span className="font-semibold">UPI ID:</span>{" "}
                        <span className="font-mono text-navy-900">
                          {paymentInstructions.upi_id}
                        </span>
                      </p>
                    )}
                    {paymentInstructions.bank_name && (
                      <p>
                        <span className="font-semibold">Bank:</span>{" "}
                        {paymentInstructions.bank_name}
                      </p>
                    )}
                    {paymentInstructions.account_number && (
                      <p>
                        <span className="font-semibold">Account No.:</span>{" "}
                        <span className="font-mono text-navy-900">
                          {paymentInstructions.account_number}
                        </span>
                      </p>
                    )}
                    {paymentInstructions.ifsc_code && (
                      <p>
                        <span className="font-semibold">IFSC:</span>{" "}
                        <span className="font-mono text-navy-900">
                          {paymentInstructions.ifsc_code}
                        </span>
                      </p>
                    )}
                    {paymentInstructions.support_contact && (
                      <p>
                        <span className="font-semibold">Support Contact:</span>{" "}
                        {paymentInstructions.support_contact}
                      </p>
                    )}
                    {paymentInstructions.instructions_note && (
                      <p className="sm:col-span-2 text-slate-600">
                        {paymentInstructions.instructions_note}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-600">
                    Online payment gateway activation is in progress and offline bank/UPI details are shared directly by our support team. Please contact{" "}
                    <a
                      href={`mailto:${supportEmail}`}
                      className="font-medium text-royal-600 hover:underline"
                    >
                      {supportEmail}
                    </a>{" "}
                    or visit our{" "}
                    <Link href="/contact" className="font-medium text-royal-600 hover:underline">
                      Support / Contact page
                    </Link>{" "}
                    for verified UPI/bank transfer details, then submit your reference below.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {isPremiumActive && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Your Premium plan is currently active.</span>
          </div>
        )}

        {moreInfoReq && !isPremiumActive && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                Additional Payment Information Requested ({moreInfoReq.requested_account_type} Premium)
              </p>
              {moreInfoReq.admin_note && (
                <p className="mt-0.5 text-amber-900">
                  Admin note: <strong>{moreInfoReq.admin_note}</strong>
                </p>
              )}
              <p className="mt-0.5 text-amber-800">
                Please correct your UTR / payment proof below and resubmit for verification.
              </p>
            </div>
          </div>
        )}

        {openReq ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                {openReq.status === "under_review"
                  ? "Under Admin Review"
                  : "Pending Admin Verification"}{" "}
                ({openReq.requested_account_type} Premium)
              </p>
              <p className="mt-0.5 text-amber-800">
                Submitted {formatIstDateTime(openReq.created_at)}
                {openReq.payment_method ? ` · ${openReq.payment_method}` : ""}
                {openReq.transaction_reference ? ` · Ref: ${openReq.transaction_reference}` : ""}
                {openReq.payment_date ? ` · Paid: ${openReq.payment_date}` : ""}.
              </p>
            </div>
          </div>
        ) : (
          !isPremiumActive && manualEnabled && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {error}
                </p>
              )}
              {submittedOk && (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  Payment verification request submitted cleanly. You will be notified once an administrator confirms receipt.
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="req-plan">Selected Subscription Plan</Label>
                  <select
                    id="req-plan"
                    value={selectedPlan}
                    onChange={(e) => handlePlanChange(e.target.value as AccountType)}
                    className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                  >
                    <option value="individual">
                      Individual Premium ({formatInrFromPaise(individualPricePaise)}/year)
                    </option>
                    <option value="business">
                      Business Premium ({formatInrFromPaise(businessPricePaise)}/year)
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-amt">Payment Amount (₹)</Label>
                  <Input
                    id="req-amt"
                    type="number"
                    min={0}
                    value={paymentAmountRupees}
                    onChange={(e) => {
                      setAmountTouched(true);
                      setPaymentAmountRupees(e.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-pay-method">Payment Method</Label>
                  <select
                    id="req-pay-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                  >
                    <option value="UPI / Bank Transfer">UPI / QR Transfer</option>
                    <option value="NEFT / RTGS / IMPS">IMPS / NEFT / RTGS Bank Transfer</option>
                    <option value="Assisted Payment Request">Assisted Payment Request</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-txn-ref">Transaction Reference / UTR</Label>
                  <Input
                    id="req-txn-ref"
                    value={transactionReference}
                    onChange={(e) => setTransactionReference(e.target.value)}
                    placeholder="e.g., UTR4321098765"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-pay-date">Payment Date</Label>
                  <Input
                    id="req-pay-date"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-note">Remarks (Optional)</Label>
                  <Input
                    id="req-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Sender name, bank, or billing remarks"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Payment Screenshot / Receipt (Optional · PNG/JPG/WebP/PDF ≤ 5 MB)</Label>
                <input
                  ref={proofInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleProofUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingProof}
                    onClick={() => proofInputRef.current?.click()}
                  >
                    {uploadingProof ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileUp className="h-4 w-4" />
                    )}
                    {proofFileName ? "Replace Screenshot / Proof" : "Upload Payment Screenshot"}
                  </Button>
                  {proofFileName && (
                    <span className="truncate text-xs text-emerald-700">{proofFileName}</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Uploaded screenshots are stored privately for review only and are never treated as automatic proof of payment.
                </p>
              </div>

              <Button type="submit" variant="royal" size="sm" disabled={busy || uploadingProof}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Submit Payment Verification Request
              </Button>
              <p className="text-[11px] leading-relaxed text-slate-500">
                365-day annual digital subscription (INR, no auto-renewal). Activates after manual verification by our support desk (
                <a href={`mailto:${supportEmail}`} className="text-royal-600 hover:underline">
                  {supportEmail}
                </a>
                ). Review our{" "}
                <Link href="/refund-policy" className="text-royal-600 hover:underline">
                  Refund Policy
                </Link>
                ,{" "}
                <Link href="/cancellation-policy" className="text-royal-600 hover:underline">
                  Cancellation Policy
                </Link>
                , and{" "}
                <Link href="/terms" className="text-royal-600 hover:underline">
                  Terms
                </Link>
                .
              </p>
            </form>
          )
        )}

        {existingRequests.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Subscription Request History
            </p>
            <div className="space-y-2">
              {existingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium capitalize text-navy-900">
                      {req.requested_account_type} Premium
                    </span>
                    {req.payment_amount_paise
                      ? ` · ${formatInrFromPaise(req.payment_amount_paise)}`
                      : ""}
                    {req.payment_method ? ` · ${req.payment_method}` : ""}
                    {req.transaction_reference ? ` · Ref: ${req.transaction_reference}` : ""}
                    {req.payment_date ? ` · Paid: ${req.payment_date}` : ""}{" "}
                    <span className="text-slate-400">· {formatIstDateTime(req.created_at)}</span>
                    {req.admin_note && (
                      <p className="mt-0.5 text-slate-600">Admin note: {req.admin_note}</p>
                    )}
                  </div>
                  <Badge
                    variant={
                      req.status === "approved"
                        ? "success"
                        : req.status === "rejected"
                        ? "danger"
                        : req.status === "under_review"
                        ? "royal"
                        : "warning"
                    }
                  >
                    {req.status === "under_review"
                      ? "Under Review"
                      : req.status === "more_info_required"
                      ? "More Info Required"
                      : req.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
