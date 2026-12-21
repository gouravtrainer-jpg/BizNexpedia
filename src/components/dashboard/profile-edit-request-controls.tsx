"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Edit3, History, Loader2, Lock, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { formatIstDateTime } from "@/lib/india/constants";
import type { EditorialStatus, ProfileEditRequestRecord } from "@/types/database";

export function ProfileEditRequestControls({
  profileId,
  displayName,
  biznexId,
  editorialStatus,
  latestRequest,
  requestHistory = [],
  compact = false,
}: {
  profileId: string;
  displayName: string;
  biznexId: string;
  editorialStatus: EditorialStatus;
  latestRequest?: ProfileEditRequestRecord | null;
  requestHistory?: ProfileEditRequestRecord[];
  compact?: boolean;
}) {
  const router = useRouter();
  const statusInfo = resolveContributorProfileEditStatus(editorialStatus, latestRequest);

  const [openModal, setOpenModal] = useState(false);
  const [reason, setReason] = useState("");
  const [intendedChanges, setIntendedChanges] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (reason.trim().length < 5) {
      setError("Please explain your reason for requesting an edit (min 5 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/profiles/${profileId}/edit-requests`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestReason: reason.trim(),
          requestedChanges: intendedChanges.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to submit edit request.");
        return;
      }
      setReason("");
      setIntendedChanges("");
      setOpenModal(false);
      setSuccessMsg("Edit request submitted cleanly. An Administrator will review it shortly.");
      router.refresh();
    } catch {
      setError("Network error submitting edit request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={compact ? "inline-flex flex-wrap items-center gap-2" : "space-y-4"}>
      {editorialStatus === "approved" && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusInfo.variant} className="gap-1">
            {!statusInfo.canEdit && <Lock className="h-3 w-3" />}
            {statusInfo.label}
          </Badge>

          {statusInfo.canRequestEdit && (
            <Button
              type="button"
              variant={compact ? "outline" : "royal"}
              size="sm"
              onClick={() => {
                setError(null);
                setOpenModal(true);
              }}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Request Profile Edit
            </Button>
          )}
        </div>
      )}

      {successMsg && !compact && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {successMsg}
        </p>
      )}

      {!compact && requestHistory.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <History className="h-3.5 w-3.5" />
            Profile Edit Request History ({requestHistory.length})
          </p>
          <div className="space-y-2 text-xs">
            {requestHistory.map((item) => (
              <div key={item.id} className="rounded-md border border-slate-200 bg-white p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold capitalize text-navy-900">
                    Status: {item.status.replace(/_/g, " ")}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {formatIstDateTime(item.created_at)}
                  </span>
                </div>
                <p className="mt-1 text-slate-700">
                  <span className="font-medium">Reason:</span> {item.request_reason}
                </p>
                {item.requested_changes && (
                  <p className="mt-0.5 text-slate-600">
                    <span className="font-medium">Intended changes:</span> {item.requested_changes}
                  </p>
                )}
                {item.rejection_reason && (
                  <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-900">
                    <span className="font-semibold">Admin feedback:</span> {item.rejection_reason}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {openModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Request Profile Edit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-navy-900">
                  Request Profile Edit Authorization
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {displayName} ({biznexId}) · Status:{" "}
                  <span className="font-semibold capitalize">{editorialStatus}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setOpenModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {error && (
                <p className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {error}
                </p>
              )}

              <div className="space-y-1.5">
                <Label htmlFor={`req-reason-${profileId}`}>
                  Reason for requesting an edit *
                </Label>
                <Textarea
                  id={`req-reason-${profileId}`}
                  required
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Updating leadership details, new branch address, or annual milestones..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`req-changes-${profileId}`}>
                  Description of intended changes (Optional)
                </Label>
                <Textarea
                  id={`req-changes-${profileId}`}
                  rows={3}
                  value={intendedChanges}
                  onChange={(e) => setIntendedChanges(e.target.value)}
                  placeholder="List specific sections, links, or facts you plan to update..."
                />
              </div>

              <p className="rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600">
                Your existing approved profile remains safe and publicly visible while you await Administrator authorization and editorial reapproval.
              </p>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => setOpenModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="royal" size="sm" disabled={submitting}>
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Submit Edit Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
