"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  Ban,
  CalendarClock,
  CheckCircle2,
  EyeOff,
  Globe,
  Loader2,
  MessageSquareWarning,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  canTransitionArticleEditorial,
  canTransitionArticlePublication,
} from "@/lib/workflows/article-status-machine";
import { formatIstDateTime } from "@/lib/india/constants";
import type { EditorialStatus, PublicationStatus } from "@/types/database";

interface ReviewConsoleArticleProps {
  id: string;
  title: string;
  slug: string;
  editorial_status: EditorialStatus;
  publication_status: PublicationStatus;
  is_scheduled?: boolean;
  scheduled_for?: string | null;
  is_featured: boolean;
  is_editors_pick?: boolean;
  editor_notes: string;
  rejected_reason: string | null;
}

type PendingConfirmationAction = "publish" | "unpublish" | "reject" | null;

function toLocalDateTimeInputValue(iso?: string | null): string {
  const base = iso ? new Date(iso) : new Date(Date.now() + 3600_000);
  if (Number.isNaN(base.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T${pad(
    base.getHours()
  )}:${pad(base.getMinutes())}`;
}

export function AdminArticleReviewConsole({
  article,
  isEditorialStaff,
  isAdmin,
}: {
  article: ReviewConsoleArticleProps;
  isEditorialStaff: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState(
    toLocalDateTimeInputValue(article.scheduled_for)
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmationAction>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const editorial = article.editorial_status;
  const pub = article.publication_status;

  const canStartReview = isEditorialStaff && canTransitionArticleEditorial(editorial, "under_review");
  const canRequestChanges =
    isEditorialStaff && canTransitionArticleEditorial(editorial, "changes_requested");
  const canApprove = isEditorialStaff && canTransitionArticleEditorial(editorial, "approved");
  const canReject = isEditorialStaff && canTransitionArticleEditorial(editorial, "rejected");

  const publishCheck = canTransitionArticlePublication(pub, "published", editorial);
  const unpublishCheck = canTransitionArticlePublication(pub, "unpublished", editorial);

  const canPublish = isAdmin && publishCheck.allowed;
  const canUnpublish = isAdmin && unpublishCheck.allowed;
  const canSchedule = isAdmin && editorial === "approved" && pub === "unpublished";

  async function runAction(
    action: string,
    payload: Record<string, unknown> = {},
    successMessage?: string
  ) {
    setBusyAction(action);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/admin/articles/${article.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const json = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        setFeedback({ type: "err", text: json.error || "Editorial action failed." });
        return;
      }
      setConfirmAction(null);
      if (["request_changes", "reject", "approve", "unpublish"].includes(action)) {
        setNote("");
      }
      setFeedback({
        type: "ok",
        text: successMessage || `Action "${action.replace(/_/g, " ")}" completed.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Network error while running action.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  function handleRequestChanges() {
    const trimmed = note.trim();
    if (trimmed.length < 5) {
      setFeedback({
        type: "err",
        text: "Enter clear correction feedback (minimum 5 characters) before requesting changes.",
      });
      return;
    }
    void runAction(
      "request_changes",
      { note: trimmed },
      "Corrections requested and author notified."
    );
  }

  function handleInitiateReject() {
    const trimmed = note.trim();
    if (trimmed.length < 5) {
      setFeedback({
        type: "err",
        text: "Provide a clear rejection reason (minimum 5 characters) before rejecting.",
      });
      return;
    }
    setFeedback(null);
    setConfirmAction("reject");
  }

  function handleSchedule() {
    if (!scheduledLocal) {
      setFeedback({ type: "err", text: "Choose a valid future date and time to schedule." });
      return;
    }
    const parsedDate = new Date(scheduledLocal);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
      setFeedback({ type: "err", text: "Scheduled timestamp must be in the future." });
      return;
    }
    void runAction(
      "schedule",
      { scheduledFor: parsedDate.toISOString(), note: note.trim() || undefined },
      `Article scheduled for automatic publication (${formatIstDateTime(parsedDate.toISOString())}).`
    );
  }

  return (
    <Card className="border-royal-200 bg-white">
      <CardHeader className="border-b border-slate-100 pb-4">
        <CardTitle className="text-base text-navy-900">
          Editorial Review &amp; Publication Decision Console
        </CardTitle>
        <CardDescription className="text-xs">
          Author privileges are independent of article quality checks. Review content, media, and SEO below before approving or publishing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 pt-5">
        {feedback && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-3 text-xs font-medium ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="editorial-review-note">
            Review Feedback / Editorial Decision Reason
          </Label>
          <Textarea
            id="editorial-review-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Write constructive feedback for Request Changes, a rejection reason for Reject, or an optional audit note for Approve / Publish / Unpublish..."
          />
          <p className="text-[11px] text-slate-500">
            Required (min 5 characters) for Request Changes and Reject. Included in author notification and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canStartReview && (
            <Button
              type="button"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("start_review", { note: note.trim() || undefined }, "Article moved to Under Review.")
              }
            >
              {busyAction === "start_review" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlayCircle className="h-4 w-4" />
              )}
              Start Review
            </Button>
          )}

          {canRequestChanges && (
            <Button
              type="button"
              variant="outline"
              className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              disabled={busyAction !== null}
              onClick={handleRequestChanges}
            >
              {busyAction === "request_changes" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageSquareWarning className="h-4 w-4" />
              )}
              Request Changes
            </Button>
          )}

          {canApprove && (
            <Button
              type="button"
              variant="royal"
              disabled={busyAction !== null}
              onClick={() =>
                runAction(
                  "approve",
                  { note: note.trim() || undefined },
                  "Article approved and ready for publication."
                )
              }
            >
              {busyAction === "approve" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Approve Article
            </Button>
          )}

          {canReject && (
            <Button
              type="button"
              variant="outline"
              className="border-red-300 bg-red-50 text-red-900 hover:bg-red-100"
              disabled={busyAction !== null}
              onClick={handleInitiateReject}
            >
              <Ban className="h-4 w-4" /> Reject Article
            </Button>
          )}
        </div>

        <div className="border-t border-slate-100 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Publication Controls (Admin / Super Admin)
            </p>
            {article.is_scheduled && article.scheduled_for && pub !== "published" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-royal-50 px-2.5 py-0.5 text-xs font-medium text-royal-800">
                <CalendarClock className="h-3.5 w-3.5" />
                Scheduled: {formatIstDateTime(article.scheduled_for)}
              </span>
            )}
          </div>

          {!isAdmin ? (
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Editors can review, request changes, approve, and reject submissions. Live publication, scheduling, and unpublishing require Admin or Super Admin privileges.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="royal"
                  disabled={!canPublish || busyAction !== null}
                  onClick={() => {
                    setFeedback(null);
                    setConfirmAction("publish");
                  }}
                >
                  <Globe className="h-4 w-4" /> Publish Live
                </Button>

                {canUnpublish && (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-red-200 text-red-700 hover:bg-red-50"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setFeedback(null);
                      setConfirmAction("unpublish");
                    }}
                  >
                    <EyeOff className="h-4 w-4" /> Unpublish
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction(
                      "toggle_featured",
                      { isFeatured: !article.is_featured },
                      !article.is_featured ? "Marked as Featured article." : "Removed Featured tag."
                    )
                  }
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {article.is_featured ? "Unfeature" : "Mark Featured"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction(
                      "toggle_editors_pick",
                      { isEditorsPick: !article.is_editors_pick },
                      !article.is_editors_pick
                        ? "Marked as Editor's Pick."
                        : "Removed Editor's Pick."
                    )
                  }
                >
                  <Award className="h-3.5 w-3.5" />
                  {article.is_editors_pick ? "Remove Editor's Pick" : "Editor's Pick"}
                </Button>
              </div>

              {editorial !== "approved" && pub !== "published" && (
                <p className="text-xs text-slate-500">
                  Approve editorial quality above before publishing or scheduling this article live.
                </p>
              )}

              {canSchedule && (
                <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="space-y-1">
                    <Label htmlFor="schedule-publish-at" className="text-xs">
                      Schedule Future Publication
                    </Label>
                    <Input
                      id="schedule-publish-at"
                      type="datetime-local"
                      value={scheduledLocal}
                      onChange={(e) => setScheduledLocal(e.target.value)}
                      className="h-9 bg-white text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busyAction !== null}
                    onClick={handleSchedule}
                  >
                    {busyAction === "schedule" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CalendarClock className="h-4 w-4" />
                    )}
                    Schedule Publication
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {confirmAction && (
          <div
            role="alertdialog"
            aria-label="Confirm editorial action"
            className="rounded-lg border-2 border-navy-800 bg-navy-50/40 p-4"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="flex-1 space-y-2">
                <p className="text-sm font-semibold text-navy-900">
                  {confirmAction === "publish"
                    ? "Confirm Live Publication"
                    : confirmAction === "unpublish"
                    ? "Confirm Unpublish Article"
                    : "Confirm Article Rejection"}
                </p>
                <p className="text-xs text-slate-700">
                  {confirmAction === "publish" && (
                    <>
                      Publishing <strong>{article.title}</strong> makes it immediately visible to all public visitors at{" "}
                      <code>/articles/{article.slug}</code> and notifies the author.
                    </>
                  )}
                  {confirmAction === "unpublish" && (
                    <>
                      Unpublishing removes <strong>{article.title}</strong> from public listings and sitemap while preserving full content and editorial history.
                    </>
                  )}
                  {confirmAction === "reject" && (
                    <>
                      Rejecting declines <strong>{article.title}</strong> with the recorded reason:{" "}
                      <em>&ldquo;{note.trim()}&rdquo;</em>. The author will be notified.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant={confirmAction === "publish" ? "royal" : "outline"}
                    size="sm"
                    className={
                      confirmAction !== "publish"
                        ? "border-red-300 bg-red-600 text-white hover:bg-red-700"
                        : ""
                    }
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction(
                        confirmAction,
                        { note: note.trim() || undefined },
                        confirmAction === "publish"
                          ? "Article published live!"
                          : confirmAction === "unpublish"
                          ? "Article unpublished."
                          : "Article rejected and author notified."
                      )
                    }
                  >
                    {busyAction === confirmAction ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    {confirmAction === "publish"
                      ? "Yes, Publish Live"
                      : confirmAction === "unpublish"
                      ? "Yes, Unpublish"
                      : "Yes, Confirm Reject"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
