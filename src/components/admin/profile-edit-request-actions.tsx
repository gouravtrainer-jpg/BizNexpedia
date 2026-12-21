"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileWarning,
  Loader2,
  Play,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileEditRequestStatus } from "@/types/database";

export function ProfileEditRequestActions({
  requestId,
  status,
  isAdmin,
  compact = false,
}: {
  requestId: string;
  status: ProfileEditRequestStatus;
  isAdmin: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pendingDialog, setPendingDialog] = useState<
    "reject_request" | "request_more_changes" | "reject_changes" | null
  >(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <p className="text-xs text-slate-500">
        Administrator privileges are required to authorize edit requests or reapprove changes.
      </p>
    );
  }

  async function execute(action: string, customReason?: string) {
    setError(null);
    setBusyAction(action);
    try {
      const res = await fetch(`/api/admin/profile-edit-requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reason: (customReason ?? reason).trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Action failed.");
        return;
      }
      setReason("");
      setPendingDialog(null);
      router.refresh();
    } catch {
      setError("Network error updating edit request.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {status === "pending" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="royal"
            size="sm"
            disabled={busyAction !== null}
            onClick={() => void execute("approve_request")}
          >
            {busyAction === "approve_request" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Approve Edit Request
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-red-300 text-red-700 hover:bg-red-50"
            disabled={busyAction !== null}
            onClick={() => {
              setError(null);
              setPendingDialog(pendingDialog === "reject_request" ? null : "reject_request");
            }}
          >
            <XCircle className="h-3.5 w-3.5" /> Reject
          </Button>
        </div>
      )}

      {(status === "submitted" || status === "under_review") && (
        <div className="space-y-3">
          {!compact && (
            <div className="space-y-1.5">
              <Label htmlFor={`edit-req-reason-${requestId}`} className="text-xs">
                Review Note / Feedback (required when requesting changes or rejecting)
              </Label>
              <Textarea
                id={`edit-req-reason-${requestId}`}
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter feedback or rejection explanation (minimum 5 characters)..."
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {status === "submitted" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void execute("start_reapproval_review")}
              >
                {busyAction === "start_reapproval_review" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Start Review
              </Button>
            )}

            <Button
              type="button"
              variant="royal"
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void execute("approve_changes")}
            >
              {busyAction === "approve_changes" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Approve Updated Profile
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              disabled={busyAction !== null}
              onClick={() => {
                if (reason.trim().length >= 5) {
                  void execute("request_more_changes");
                } else {
                  setPendingDialog("request_more_changes");
                }
              }}
            >
              <FileWarning className="h-3.5 w-3.5" /> Request Additional Changes
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-red-300 text-red-700 hover:bg-red-50"
              disabled={busyAction !== null}
              onClick={() => {
                if (reason.trim().length >= 5) {
                  void execute("reject_changes");
                } else {
                  setPendingDialog("reject_changes");
                }
              }}
            >
              <XCircle className="h-3.5 w-3.5" /> Reject Changes
            </Button>
          </div>
        </div>
      )}

      {pendingDialog && (
        <div className="rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs">
          <p className="font-semibold text-navy-900">
            {pendingDialog === "reject_request"
              ? "Confirm Rejection of Edit Request"
              : pendingDialog === "request_more_changes"
              ? "Provide Additional Changes Feedback"
              : "Confirm Rejection of Submitted Changes"}
          </p>
          <p className="mt-0.5 text-slate-600">
            The existing approved profile remains preserved publicly. Enter a clear reason (min 5 chars):
          </p>
          <Textarea
            rows={2}
            className="mt-2 bg-white text-xs"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for contributor notification..."
          />
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              variant={pendingDialog === "request_more_changes" ? "royal" : "outline"}
              size="sm"
              className={
                pendingDialog !== "request_more_changes"
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : ""
              }
              disabled={busyAction !== null}
              onClick={() => {
                if (reason.trim().length < 5) {
                  setError("Enter at least 5 characters before confirming.");
                  return;
                }
                void execute(pendingDialog, reason);
              }}
            >
              {busyAction === pendingDialog && (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              )}
              Confirm
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingDialog(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
