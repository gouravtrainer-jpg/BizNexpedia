"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Reply,
  Star,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ArticleCommentDisplay, ArticleReviewDisplay } from "@/types/database";

interface EngagementProps {
  slug: string;
  isAuthenticated: boolean;
  isOwnArticle?: boolean;
  reviewsAllowed?: boolean;
  currentUserId?: string | null;
  isAdmin?: boolean;
  initialRatingAvg: number;
  initialRatingCount: number;
  initialMyRating: { rating: number; title: string; body: string } | null;
  initialReviews: ArticleReviewDisplay[];
  initialComments: ArticleCommentDisplay[];
}

export function ArticleEngagementPanel({
  slug,
  isAuthenticated,
  isOwnArticle = false,
  reviewsAllowed = true,
  currentUserId,
  isAdmin = false,
  initialRatingAvg,
  initialRatingCount,
  initialMyRating,
  initialReviews,
  initialComments,
}: EngagementProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const intent = searchParams.get("intent");
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [authIntent, setAuthIntent] = useState<"comment" | "rate" | "review" | "report">("comment");
  const [showArticleReport, setShowArticleReport] = useState(false);
  const [articleReportReason, setArticleReportReason] = useState<
    "misinformation" | "plagiarism" | "spam" | "harassment" | "other"
  >("misinformation");
  const [articleReportDetails, setArticleReportDetails] = useState("");
  const [articleReportMsg, setArticleReportMsg] = useState<string | null>(null);
  const [articleReportErr, setArticleReportErr] = useState<string | null>(null);

  // Ratings & Reviews state
  const [ratingValue, setRatingValue] = useState<number>(initialMyRating?.rating ?? 0);
  const [reviewTitle, setReviewTitle] = useState<string>(initialMyRating?.title ?? "");
  const [reviewBody, setReviewBody] = useState<string>(initialMyRating?.body ?? "");
  const [reviews, setReviews] = useState<ArticleReviewDisplay[]>(initialReviews);
  const [ratingAvg, setRatingAvg] = useState(initialRatingAvg);
  const [ratingCount, setRatingCount] = useState(initialRatingCount);
  const [hasExistingRating, setHasExistingRating] = useState(Boolean(initialMyRating));
  const [savingRating, setSavingRating] = useState(false);
  const [ratingFeedback, setRatingFeedback] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);

  // Comments state
  const [comments, setComments] = useState<ArticleCommentDisplay[]>(initialComments);
  const [commentBody, setCommentBody] = useState("");
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [commentMsg, setCommentMsg] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);

  const loginReturnHref = `/auth/login?redirect=${encodeURIComponent(`/articles/${slug}?intent=${authIntent}#discussion`)}`;

  useEffect(() => {
    if (isAuthenticated && intent) {
      const targetId =
        intent === "rate" || intent === "review" ? "article-rating-box" : "article-comment-box";
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [isAuthenticated, intent]);

  async function submitArticleReport(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      setAuthIntent("report");
      setShowAuthPrompt(true);
      return;
    }
    setArticleReportErr(null);
    setArticleReportMsg(null);
    const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: articleReportReason, details: articleReportDetails }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setArticleReportErr(data.error || "Could not submit report.");
      return;
    }
    setArticleReportMsg("Article report submitted to editorial moderators.");
    setArticleReportDetails("");
    setShowArticleReport(false);
  }

  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((r) => r.rating === stars).length;
    const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
    return { stars, count, pct };
  });

  async function submitRatingAndReview(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      return;
    }
    if (ratingValue < 1 || ratingValue > 5) {
      setRatingError("Please select a star rating from 1 to 5.");
      return;
    }
    setSavingRating(true);
    setRatingError(null);
    setRatingFeedback(null);

    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: ratingValue,
          title: reviewTitle,
          body: reviewBody,
        }),
      });
      if (res.status === 401) {
        setShowAuthPrompt(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setRatingError(data.error || "Could not submit rating.");
        return;
      }

      if (!hasExistingRating) {
        const nextCount = ratingCount + 1;
        setRatingAvg(((ratingAvg * ratingCount + ratingValue) / nextCount));
        setRatingCount(nextCount);
        setHasExistingRating(true);
      }
      setRatingFeedback(
        hasExistingRating
          ? "Your rating and review were updated."
          : "Thank you! Your rating has been recorded."
      );
      router.refresh();
    } catch {
      setRatingError("Failed to save your rating.");
    } finally {
      setSavingRating(false);
    }
  }

  async function deleteMyRating() {
    if (!isAuthenticated) return;
    setSavingRating(true);
    setRatingError(null);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/rating`, {
        method: "DELETE",
      });
      if (res.ok) {
        setHasExistingRating(false);
        setRatingValue(0);
        setReviewTitle("");
        setReviewBody("");
        setReviews((prev) => prev.filter((r) => r.user_id !== currentUserId));
        setRatingFeedback("Your rating and review have been removed.");
        router.refresh();
      }
    } finally {
      setSavingRating(false);
    }
  }

  async function submitNewComment(parentId: string | null) {
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      return;
    }
    const text = (parentId ? replyBody : commentBody).trim();
    if (text.length < 2) {
      setCommentError("Please enter at least 2 characters.");
      return;
    }
    setSavingComment(true);
    setCommentError(null);
    setCommentMsg(null);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text, parentId }),
      });
      if (res.status === 401) {
        setShowAuthPrompt(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setCommentError(data.error || "Could not post comment.");
        return;
      }

      if (parentId) {
        setReplyBody("");
        setReplyParentId(null);
      } else {
        setCommentBody("");
      }

      if (data.moderationPending) {
        setCommentMsg("Comment submitted and awaiting editorial moderation.");
      } else if (data.comment) {
        setComments((prev) => [...prev, data.comment as ArticleCommentDisplay]);
        setCommentMsg("Comment posted.");
      }
    } catch {
      setCommentError("Failed to post comment.");
    } finally {
      setSavingComment(false);
    }
  }

  async function saveCommentEdit(commentId: string) {
    if (!editBody.trim()) return;
    setSavingComment(true);
    setCommentError(null);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/comments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId, body: editBody.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCommentError(data.error || "Failed to update comment.");
        return;
      }
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, body: data.comment.body, edited_at: data.comment.edited_at }
            : c
        )
      );
      setEditingCommentId(null);
    } finally {
      setSavingComment(false);
    }
  }

  async function deleteComment(commentId: string) {
    setSavingComment(true);
    setCommentError(null);
    try {
      const res = await fetch(
        `/api/articles/${encodeURIComponent(slug)}/comments?commentId=${encodeURIComponent(commentId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
      } else {
        const d = await res.json().catch(() => ({}));
        setCommentError(d.error || "Could not delete comment.");
      }
    } finally {
      setSavingComment(false);
    }
  }

  async function reportComment(commentId: string) {
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      return;
    }
    setReportingId(commentId);
    setCommentError(null);
    try {
      const res = await fetch(`/api/articles/comments/${encodeURIComponent(commentId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "spam", details: "Flagged from article reader" }),
      });
      const data = await res.json();
      if (res.ok) {
        setCommentMsg("Comment reported to moderators for review.");
      } else {
        setCommentError(data.error || "Could not submit report.");
      }
    } finally {
      setReportingId(null);
    }
  }

  const rootComments = comments.filter((c) => !c.parent_id);
  const repliesMap = new Map<string, ArticleCommentDisplay[]>();
  for (const c of comments) {
    if (c.parent_id) {
      const arr = repliesMap.get(c.parent_id) ?? [];
      arr.push(c);
      repliesMap.set(c.parent_id, arr);
    }
  }

  function renderCommentItem(c: ArticleCommentDisplay, isReply = false) {
    const canModify = Boolean(currentUserId && (c.user_id === currentUserId || isAdmin));
    const isEditing = editingCommentId === c.id;
    const childReplies = repliesMap.get(c.id) ?? [];

    return (
      <div
        key={c.id}
        className={`rounded-lg border border-slate-200 bg-white p-4 ${
          isReply ? "ml-6 border-l-2 border-l-royal-300 sm:ml-10" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-800 text-xs font-semibold text-white">
              {(c.author_name || "B").slice(0, 1).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-semibold text-navy-900">{c.author_name}</p>
              <p className="text-[11px] text-slate-400">
                {new Date(c.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                {c.edited_at ? " (edited)" : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    setShowAuthPrompt(true);
                    return;
                  }
                  setReplyParentId(replyParentId === c.id ? null : c.id);
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
              >
                <Reply className="h-3 w-3" /> Reply
              </button>
            )}
            {canModify && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommentId(c.id);
                    setEditBody(c.body);
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => void deleteComment(c.id)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </>
            )}
            {currentUserId !== c.user_id && (
              <button
                type="button"
                disabled={reportingId === c.id}
                onClick={() => void reportComment(c.id)}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
              >
                <Flag className="h-3 w-3" /> Report
              </button>
            )}
          </div>
        </div>

        {isEditing ? (
          <div className="mt-3 space-y-2">
            <Textarea
              rows={2}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
            />
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="royal" disabled={savingComment} onClick={() => void saveCommentEdit(c.id)}>
                Save Edit
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditingCommentId(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {c.body}
          </p>
        )}

        {replyParentId === c.id && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            <Textarea
              rows={2}
              placeholder={`Reply to ${c.author_name}...`}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
            />
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="royal"
                disabled={savingComment}
                onClick={() => void submitNewComment(c.id)}
              >
                Post Reply
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setReplyParentId(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {childReplies.length > 0 && (
          <div className="mt-3 space-y-2.5">
            {childReplies.map((reply) => renderCommentItem(reply, true))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section id="discussion" className="space-y-8 border-t border-slate-200 pt-10">
      {/* Login Prompt Modal / Banner when guest attempts review or comment */}
      {!isAuthenticated && (
        <div
          className={`rounded-xl border p-5 ${
            showAuthPrompt
              ? "border-royal-300 bg-royal-50 shadow-sm"
              : "border-slate-200 bg-slate-50"
          }`}
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-royal-600" />
              <div>
                <p className="font-semibold text-navy-900">
                  {showAuthPrompt
                    ? "Sign in required to submit ratings, reviews, or comments"
                    : "Join the discussion with a free BizNexpedia account"}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Free account access — no paid plan or profile verification required. You will return directly to this article after signing in.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button asChild variant="royal" size="sm">
                <Link href={loginReturnHref}>Sign In</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/auth/register">Create Free Account</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Rating & Written Review Card */}
      <Card id="article-rating-box">
        <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="font-serif text-xl text-navy-900">
              Reader Ratings & Reviews
            </CardTitle>
            <p className="text-xs text-slate-500">
              One verified reader rating per account · Optional written review
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  setAuthIntent("report");
                  setShowAuthPrompt(true);
                  return;
                }
                setShowArticleReport((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <Flag className="h-3.5 w-3.5" /> Report Article
            </button>
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <Star className="h-5 w-5 fill-gold-400 text-gold-500" />
              <span className="text-lg font-bold text-navy-900">
                {ratingCount > 0 ? ratingAvg.toFixed(1) : "—"}
              </span>
              <span className="text-xs text-slate-500">({ratingCount} ratings)</span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {articleReportMsg && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {articleReportMsg}
            </p>
          )}
          {showArticleReport && (
            <form onSubmit={submitArticleReport} className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-xs font-semibold text-navy-900">Report Editorial or Policy Issue</p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={articleReportReason}
                  onChange={(e) => setArticleReportReason(e.target.value as typeof articleReportReason)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="misinformation">Inaccurate / Misinformation</option>
                  <option value="plagiarism">Plagiarism / Copyright</option>
                  <option value="spam">Promotional Spam</option>
                  <option value="harassment">Abusive Content</option>
                  <option value="other">Other</option>
                </select>
                <Input
                  placeholder="Optional supporting details..."
                  value={articleReportDetails}
                  onChange={(e) => setArticleReportDetails(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" size="sm" variant="destructive">
                  Submit Report
                </Button>
              </div>
              {articleReportErr && <p className="text-xs text-red-600">{articleReportErr}</p>}
            </form>
          )}

          {reviews.length > 0 && (
            <div className="grid gap-1.5 rounded-lg border border-slate-100 bg-slate-50/60 p-3 sm:max-w-sm">
              {distribution.map((row) => (
                <div key={row.stars} className="flex items-center gap-2 text-xs">
                  <span className="w-8 font-medium text-navy-800">{row.stars}★</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-gold-400"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right text-slate-500">{row.count}</span>
                </div>
              ))}
            </div>
          )}

          {!reviewsAllowed ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <span>
                Public star ratings and written reviews on this entry require an active Paid / Premium plan.
              </span>
              <Link
                href="/pricing"
                className="font-semibold text-royal-600 hover:underline"
              >
                Upgrade Plan
              </Link>
            </div>
          ) : isOwnArticle ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Authors cannot rate or review their own published articles.
            </div>
          ) : (
            <form onSubmit={submitRatingAndReview} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-navy-900">
                {hasExistingRating ? "Update your rating:" : "Rate this article:"}
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} stars`}
                    onClick={() => {
                      if (!isAuthenticated) {
                        setAuthIntent("rate");
                        setShowAuthPrompt(true);
                        return;
                      }
                      setRatingValue(star);
                    }}
                    className="rounded p-1 hover:bg-white"
                  >
                    <Star
                      className={`h-6 w-6 ${
                        star <= ratingValue
                          ? "fill-gold-400 text-gold-500"
                          : "text-slate-300"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {ratingError && <p className="text-xs text-red-600">{ratingError}</p>}
            {ratingFeedback && <p className="text-xs text-emerald-700">{ratingFeedback}</p>}

            <Input
              placeholder="Optional review headline"
              value={reviewTitle}
              onChange={(e) => {
                if (!isAuthenticated) setShowAuthPrompt(true);
                setReviewTitle(e.target.value);
              }}
            />
            <Textarea
              rows={2}
              placeholder="Share key takeaways or constructive critique (optional)..."
              value={reviewBody}
              onChange={(e) => {
                if (!isAuthenticated) setShowAuthPrompt(true);
                setReviewBody(e.target.value);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="royal" size="sm" disabled={savingRating}>
                {savingRating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {hasExistingRating ? "Update Rating & Review" : "Submit Rating"}
              </Button>
              {hasExistingRating && (
                <Button type="button" variant="outline" size="sm" disabled={savingRating} onClick={() => void deleteMyRating()}>
                  Delete My Review
                </Button>
              )}
            </div>
          </form>
          )}
          {reviews.length > 0 && (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div key={rev.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-navy-900">{rev.reviewer_name}</p>
                    <div className="flex items-center gap-1 text-xs font-semibold text-navy-800">
                      <Star className="h-3.5 w-3.5 fill-gold-400 text-gold-500" />
                      {rev.rating}/5
                    </div>
                  </div>
                  {rev.title && <p className="mt-1 text-sm font-medium text-navy-800">{rev.title}</p>}
                  {rev.body && <p className="mt-1 text-sm text-slate-600">{rev.body}</p>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Threaded Comments Section */}
      <Card id="article-comment-box">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-xl text-navy-900">
            <MessageSquare className="h-5 w-5 text-royal-600" />
            Discussion ({comments.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {commentError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {commentError}
            </div>
          )}
          {commentMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {commentMsg}
            </div>
          )}

          <div className="space-y-2">
            <Textarea
              rows={3}
              placeholder={
                isAuthenticated
                  ? "Write a thoughtful comment or question..."
                  : "Sign in with your free account to add a comment..."
              }
              value={commentBody}
              onFocus={() => {
                if (!isAuthenticated) setShowAuthPrompt(true);
              }}
              onChange={(e) => setCommentBody(e.target.value)}
            />
            <Button
              type="button"
              variant="royal"
              size="sm"
              disabled={savingComment}
              onClick={() => void submitNewComment(null)}
            >
              {savingComment && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Post Comment
            </Button>
          </div>

          {rootComments.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              No comments yet. Start the discussion above.
            </p>
          ) : (
            <div className="space-y-3">
              {rootComments.map((c) => renderCommentItem(c))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
