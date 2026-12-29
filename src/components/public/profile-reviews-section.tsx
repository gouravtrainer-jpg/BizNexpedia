"use client";

import { useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Clock, Loader2, Lock, ShieldCheck, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PublicProfileReview } from "@/types/database";

interface ProfileReviewsSectionProps {
  profileId: string;
  profileSlug: string;
  profileName: string;
  profileCategoryLabel?: string;
  profileRole?: string;
  profileLocation?: string;
  profileOverview?: string;
  isAuthenticated: boolean;
  isOwnProfile: boolean;
  canSubmitPaidReview: boolean;
  initialReviews: PublicProfileReview[];
  initialMyReview?: PublicProfileReview | null;
}

export function ProfileReviewsSection({
  profileId,
  profileSlug,
  profileName,
  profileCategoryLabel,
  profileRole,
  profileLocation,
  profileOverview,
  isAuthenticated,
  isOwnProfile,
  canSubmitPaidReview,
  initialReviews,
  initialMyReview = null,
}: ProfileReviewsSectionProps) {
  const [reviews] = useState<PublicProfileReview[]>(initialReviews);
  const [myReview, setMyReview] = useState<PublicProfileReview | null>(initialMyReview);
  const [rating, setRating] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const ratingCount = reviews.length;
  const ratingAvg =
    ratingCount > 0
      ? (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / ratingCount).toFixed(1)
      : "—";

  const loginHref = `/auth/login?redirect=${encodeURIComponent(`/profiles/${profileSlug}#reviews`)}`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (rating < 1 || rating > 5) {
      setErrorMsg("Please select a star rating between 1 and 5.");
      return;
    }
    if (!title.trim() && !body.trim()) {
      setErrorMsg("Please enter a review headline or comment.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/profiles/${profileId}/reviews`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, title: title.trim(), body: body.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || "Unable to submit review.");
        return;
      }
      setMyReview(json.review as PublicProfileReview);
      setSuccessMsg(
        json.message || "Your review has been submitted and is pending moderation."
      );
      setTitle("");
      setBody("");
      setRating(0);
    } catch {
      setErrorMsg("Network error submitting review.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="reviews" className="scroll-mt-36">
      <Card className="overflow-hidden rounded-2xl border-slate-200/90 bg-white shadow-[0_2px_14px_rgba(16,43,89,0.04)]">
        <CardHeader className="flex flex-col gap-3 border-b border-slate-100 bg-[#F5F7FB]/65 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#F2D98B]/25 text-[#845E18]">
              <Star className="h-4.5 w-4.5 fill-[#D4AF37] text-[#A67C22]" />
            </div>
            <div>
              <CardTitle className="font-serif text-lg font-bold text-[#14243A] sm:text-xl">
                Verified Member Reviews
              </CardTitle>
              <p className="mt-0.5 text-xs text-[#667085]">
                Paid-plan member ratings &amp; feedback for {profileName}.
              </p>
            </div>
          </div>
          <div className="flex w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-xs">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`h-3.5 w-3.5 ${
                    ratingCount > 0 && s <= Math.round(Number(ratingAvg))
                      ? "fill-[#D4AF37] text-[#A67C22]"
                      : "text-slate-200"
                  }`}
                />
              ))}
            </div>
            <span className="text-base font-bold text-[#14243A]">{ratingAvg}</span>
            <span className="text-xs text-[#667085]">
              ({ratingCount} {ratingCount === 1 ? "review" : "reviews"})
            </span>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 p-5 sm:p-6">
          {(profileCategoryLabel || profileRole || profileLocation || profileOverview) && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-navy-900">About {profileName}</span>
                {profileCategoryLabel && (
                  <Badge variant="outline" className="bg-white text-[11px] text-navy-800">
                    {profileCategoryLabel}
                  </Badge>
                )}
                {profileRole && (
                  <span className="font-medium text-royal-700">· {profileRole}</span>
                )}
                {profileLocation && (
                  <span className="text-slate-500">· {profileLocation}</span>
                )}
              </div>
              {profileOverview && (
                <p className="mt-1.5 line-clamp-3 leading-relaxed text-slate-600">
                  {profileOverview}
                </p>
              )}
            </div>
          )}

          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <span className="inline-flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-500" />
                Sign in with an active Paid Plan account to submit a profile review.
              </span>
              <Link
                href={loginHref}
                className="font-semibold text-royal-600 hover:underline"
              >
                Sign In to Review
              </Link>
            </div>
          ) : isOwnProfile ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Profile owners cannot review their own profile.
            </div>
          ) : myReview ? (
            <div className="space-y-2 rounded-lg border border-royal-200 bg-royal-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-navy-900">
                  Your Submitted Review ({myReview.rating}/5 ★)
                </span>
                <Badge
                  variant={
                    myReview.status === "approved"
                      ? "success"
                      : myReview.status === "rejected"
                      ? "danger"
                      : "warning"
                  }
                >
                  {myReview.status === "approved" ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Published
                    </span>
                  ) : myReview.status === "rejected" ? (
                    "Declined"
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Pending Moderation
                    </span>
                  )}
                </Badge>
              </div>
              {myReview.title && (
                <p className="text-sm font-semibold text-navy-900">{myReview.title}</p>
              )}
              {myReview.body && (
                <p className="text-sm text-slate-700">{myReview.body}</p>
              )}
              {successMsg && (
                <p className="text-xs font-medium text-emerald-700">{successMsg}</p>
              )}
            </div>
          ) : !canSubmitPaidReview ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-950">
              <span className="inline-flex items-center gap-2">
                <Award className="h-4 w-4 shrink-0 text-amber-700" />
                Only active Paid Plan users (Individual Premium or Business Premium) can write profile reviews.
              </span>
              <Link
                href="/pricing"
                className="font-semibold text-royal-600 hover:underline"
              >
                View Paid Plans
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-navy-900">
                    Write a Profile Review
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Verified Paid Plan benefit
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} stars for profile`}
                      onClick={() => setRating(star)}
                      className="rounded p-1 hover:bg-white"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          star <= rating
                            ? "fill-gold-400 text-gold-500"
                            : "text-slate-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
              {successMsg && <p className="text-xs text-emerald-700">{successMsg}</p>}

              <Input
                placeholder="Review headline (e.g., Thorough guidance & clarity)"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Textarea
                rows={3}
                placeholder="Share your authentic experience working with or learning from this member..."
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                    </>
                  ) : (
                    "Submit Profile Review"
                  )}
                </Button>
              </div>
            </form>
          )}

          {reviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-[#F5F7FB]/70 px-4 py-6 text-center">
              <p className="text-xs font-medium text-[#667085]">
                No published member reviews yet. Paid-plan members can be the first to leave a verified review.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl border border-slate-200/90 bg-[#F5F7FB]/50 p-4 transition-colors hover:border-[#D4AF37]/60 hover:bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#102B59]/15 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#102B59]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                        Verified Paid Member
                      </span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3.5 w-3.5 ${
                              s <= rev.rating
                                ? "fill-[#D4AF37] text-[#A67C22]"
                                : "text-slate-200"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#667085]">
                      {new Date(rev.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  {rev.title && (
                    <p className="mt-2 text-sm font-semibold text-[#14243A]">
                      {rev.title}
                    </p>
                  )}
                  {rev.body && (
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                      {rev.body}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
