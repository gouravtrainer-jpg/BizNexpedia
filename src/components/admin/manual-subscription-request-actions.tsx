"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, HelpCircle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ManualSubscriptionRequestActions({
  requestId,
  currentStatus = "pending",
  existingInternalNotes = "",
}: {
  requestId: string;
  currentStatus?: string;
  existingInternalNotes?: string;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [internalNotes, setInternalNotes] = useState(existingInternalNotes);
  const [busy, setBusy] = useState<
    "under_review" | "approved" | "rejected" | "more_info_required" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDecision(
    decision: "under_review" | "approved" | "rejected" | "more_info_required"
  ) {
    const trimmed =
      reason.trim() ||
      (decision === "under_review" ? "Marked under administrative review." : "");
    if (trimmed.length < 4) {
      setError("Enter a brief reason (min 4 chars) before updating this request.");
      return;
    }
    setBusy(decision);
    setError(null);
    try {
      const res = await fetch(`/api/admin/subscription-requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reason: trimmed,
          internalNotes: internalNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Action failed.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error communicating with server.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Decision reason * (min 4 chars)"
          className="h-8 w-48 text-xs"
        />
        <Input
          value={internalNotes}
          onChange={(e) => setInternalNotes(e.target.value)}
          placeholder="Internal admin notes (optional)"
          className="h-8 w-48 text-xs"
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {currentStatus !== "under_review" && (
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(busy)}
            onClick={() => void handleDecision("under_review")}
            className="h-8"
          >
            {busy === "under_review" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
            Mark Under Review
          </Button>
        )}
        {currentStatus !== "more_info_required" && (
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(busy)}
            onClick={() => void handleDecision("more_info_required")}
            className="h-8 border-amber-300 text-amber-800 hover:bg-amber-50"
          >
            {busy === "more_info_required" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <HelpCircle className="h-3.5 w-3.5" />
            )}
            Request Info
          </Button>
        )}
        <Button
          size="sm"
          variant="royal"
          disabled={Boolean(busy)}
          onClick={() => void handleDecision("approved")}
          className="h-8"
        >
          {busy === "approved" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          Approve
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={Boolean(busy)}
          onClick={() => void handleDecision("rejected")}
          className="h-8"
        >
          {busy === "rejected" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <X className="h-3.5 w-3.5" />
          )}
          Reject
        </Button>
      </div>
      {error && <p className="text-right text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
