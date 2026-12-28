"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Save, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";

export function PaymentGatewaySettingsPanel({
  initialGateway,
}: {
  initialGateway: EffectivePaymentGatewaySettings;
}) {
  const router = useRouter();
  const [manualEnabled, setManualEnabled] = useState(initialGateway.manualEnabled);
  const [razorpayEnabled, setRazorpayEnabled] = useState(
    initialGateway.razorpayEnabledInAdmin
  );
  const [taxPercent, setTaxPercent] = useState(String(initialGateway.taxPercent ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (!manualEnabled && !razorpayEnabled) {
      setError("Keep at least one payment mode enabled (Manual or Razorpay).");
      return;
    }

    const parsedTax = Number(taxPercent);
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 50) {
      setError("Tax percentage must be between 0 and 50.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "payment_gateway_config",
          manualEnabled,
          razorpayEnabled,
          taxPercent: Math.round(parsedTax * 100) / 100,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to save payment gateway configuration.");
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("Network error communicating with server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Server Env Mode
          </p>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant="outline" className="uppercase">
              PAYMENT_MODE={initialGateway.envMode}
            </Badge>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Razorpay Keys
          </p>
          <div className="mt-1 flex items-center gap-2">
            <Badge
              variant={
                initialGateway.keyMode === "live"
                  ? "success"
                  : initialGateway.keyMode === "test"
                  ? "royal"
                  : "warning"
              }
            >
              {initialGateway.keyMode === "live"
                ? "Live Mode"
                : initialGateway.keyMode === "test"
                ? "Test Mode"
                : "Not Configured"}
            </Badge>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Webhook Signature Secret
          </p>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant={initialGateway.webhookConfigured ? "success" : "warning"}>
              {initialGateway.webhookConfigured ? "Configured" : "Not Configured"}
            </Badge>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Effective Checkout Status
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge variant={initialGateway.manualEnabled ? "success" : "neutral"}>
              Manual: {initialGateway.manualEnabled ? "ON" : "OFF"}
            </Badge>
            <Badge variant={initialGateway.razorpayActive ? "royal" : "neutral"}>
              Razorpay: {initialGateway.razorpayActive ? "ON" : "OFF"}
            </Badge>
          </div>
        </div>
      </div>

      {(!initialGateway.keyIdsMatch || !initialGateway.hasCredentials || !initialGateway.webhookConfigured || initialGateway.envOverrideBlockingOnline) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">Online Checkout Readiness Notice</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {!initialGateway.keyIdsMatch && (
              <li>
                Mismatch detected between server <code className="font-mono">RAZORPAY_KEY_ID</code>{" "}
                and public <code className="font-mono">NEXT_PUBLIC_RAZORPAY_KEY_ID</code>. Both
                environment variables must reference the exact same Test or Live Key ID.
              </li>
            )}
            {initialGateway.envOverrideBlockingOnline && (
              <li>
                Server environment variable <code className="font-mono">PAYMENT_MODE=manual</code>{" "}
                currently blocks online checkout even when Razorpay is toggled on here. Set{" "}
                <code className="font-mono">PAYMENT_MODE=both</code> (or{" "}
                <code className="font-mono">razorpay</code>) in Hostinger to accept online payments.
              </li>
            )}
            {!initialGateway.hasCredentials && (
              <li>
                Server environment is missing <code className="font-mono">RAZORPAY_KEY_ID</code> /{" "}
                <code className="font-mono">NEXT_PUBLIC_RAZORPAY_KEY_ID</code> and{" "}
                <code className="font-mono">RAZORPAY_KEY_SECRET</code>. Secrets must be configured
                only in Hostinger / server env variables, never in the database.
              </li>
            )}
            {!initialGateway.webhookConfigured && (
              <li>
                <code className="font-mono">RAZORPAY_WEBHOOK_SECRET</code> is not configured yet.
                Configure it before going live so Razorpay webhooks can verify signatures.
              </li>
            )}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <Label>Quick Global Mode Preset</Label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={manualEnabled && !razorpayEnabled ? "royal" : "outline"}
            onClick={() => {
              setManualEnabled(true);
              setRazorpayEnabled(false);
            }}
          >
            Manual Only
          </Button>
          <Button
            type="button"
            size="sm"
            variant={!manualEnabled && razorpayEnabled ? "royal" : "outline"}
            onClick={() => {
              setManualEnabled(false);
              setRazorpayEnabled(true);
            }}
          >
            Razorpay Only
          </Button>
          <Button
            type="button"
            size="sm"
            variant={manualEnabled && razorpayEnabled ? "royal" : "outline"}
            onClick={() => {
              setManualEnabled(true);
              setRazorpayEnabled(true);
            }}
          >
            Both Simultaneous (Recommended)
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-sm hover:border-navy-300">
          <input
            type="checkbox"
            checked={manualEnabled}
            onChange={(e) => setManualEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-royal-600"
          />
          <div>
            <p className="font-medium text-navy-900">Enable Manual Payment (Mode A)</p>
            <p className="text-xs text-slate-600">
              Allow customers to pay via UPI / bank transfer, upload payment proof, and submit a UTR
              reference for admin verification.
            </p>
          </div>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-sm hover:border-navy-300">
          <input
            type="checkbox"
            checked={razorpayEnabled}
            onChange={(e) => setRazorpayEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-royal-600"
          />
          <div>
            <p className="font-medium text-navy-900">Enable Razorpay Online Payment (Mode B)</p>
            <p className="text-xs text-slate-600">
              Allow instant online checkout via Razorpay when server keys and{" "}
              <code className="font-mono">PAYMENT_MODE=both|razorpay</code> are configured.
            </p>
          </div>
        </label>
      </div>

      <div className="max-w-xs space-y-1.5">
        <Label htmlFor="gateway-tax-percent">Applicable GST / Tax Rate (%)</Label>
        <Input
          id="gateway-tax-percent"
          type="number"
          min={0}
          max={50}
          step="0.01"
          value={taxPercent}
          onChange={(e) => setTaxPercent(e.target.value)}
        />
        <p className="text-[11px] text-slate-500">
          Applied server-side when creating Razorpay orders (set 0 for tax-inclusive pricing).
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>API keys &amp; webhook secrets remain isolated in server environment variables.</span>
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Gateway Configuration
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md bg-red-50 p-2.5 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saved && (
        <div className="flex items-center gap-2 rounded-md bg-emerald-50 p-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Payment gateway configuration saved.</span>
        </div>
      )}
    </form>
  );
}
