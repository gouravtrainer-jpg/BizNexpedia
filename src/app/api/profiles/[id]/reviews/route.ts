import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { articleRatingReviewSchema } from "@/lib/validation/article-schemas";
import { stripHtmlToPlainText } from "@/lib/articles/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { isSupabaseConfigured } from "@/lib/utils";
import type { PublicProfileReview } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function computeReviewStats(reviews: PublicProfileReview[]) {
  const count = reviews.length;
  const average =
    count > 0
      ? Number(
          (reviews.reduce((sum, item) => sum + Number(item.rating || 0), 0) / count).toFixed(1)
        )
      : 0;
  return { ratingAverage: average, ratingCount: count };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  const supabase = await createClient();
  const ctx = await getCurrentUserContext();

  const { data: rpcReviews, error } = await supabase.rpc("get_public_reviews", {
    p_profile_id: id,
    p_limit: 50,
    p_offset: 0,
  });

  if (error) {
    return NextResponse.json({ error: "Failed to load profile reviews." }, { status: 500 });
  }

  const reviews = ((rpcReviews as PublicProfileReview[] | null) ?? []).map((r) => ({
    ...r,
    rating: Number(r.rating),
  }));

  let myReview: PublicProfileReview | null = null;
  if (ctx?.userId) {
    const { data: ownRow } = await supabase
      .from("reviews")
      .select("id, profile_id, rating, title, body, status, created_at, updated_at")
      .eq("profile_id", id)
      .eq("author_user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ownRow) {
      myReview = ownRow as PublicProfileReview;
    }
  }

  const stats = computeReviewStats(reviews);
  return NextResponse.json({
    reviews,
    ...stats,
    myReview,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Please sign in with a Paid Plan account to submit a profile review." },
      { status: 401 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profile:review:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many review requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = articleRatingReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid rating (1–5 stars) and clean review text.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cleanTitle = stripHtmlToPlainText(parsed.data.title ?? "");
  const cleanBody = stripHtmlToPlainText(parsed.data.body ?? "");

  if (!cleanTitle && !cleanBody) {
    return NextResponse.json(
      { error: "Please write a headline or review comment alongside your star rating." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  let admin = supabase;
  try {
    admin = createAdminClient();
  } catch {
    // Fallback to authenticated SSR client in environments without service-role key
  }

  const { data: targetProfile, error: profErr } = await admin
    .from("profiles")
    .select("id, owner_user_id, display_name, slug, publication_status, deleted_at")
    .eq("id", id)
    .maybeSingle();

  if (
    profErr ||
    !targetProfile ||
    targetProfile.deleted_at ||
    targetProfile.publication_status !== "published"
  ) {
    return NextResponse.json({ error: "Published profile not found." }, { status: 404 });
  }

  if (targetProfile.owner_user_id === ctx.userId) {
    return NextResponse.json(
      { error: "Profile owners cannot review their own profile." },
      { status: 403 }
    );
  }

  const reviewerEnt = await getUserAccountEntitlement(ctx.userId, {
    client: admin,
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });

  if (!reviewerEnt.isPremiumActive) {
    return NextResponse.json(
      {
        error:
          "Only Paid Plan members (Individual Premium or Business Premium) can submit profile reviews.",
      },
      { status: 403 }
    );
  }

  const { data: existingReview } = await admin
    .from("reviews")
    .select("id")
    .eq("profile_id", id)
    .eq("author_user_id", ctx.userId)
    .limit(1)
    .maybeSingle();

  if (existingReview) {
    return NextResponse.json(
      { error: "You have already submitted a review for this profile." },
      { status: 409 }
    );
  }

  const { data: inserted, error: insErr } = await supabase
    .from("reviews")
    .insert({
      profile_id: id,
      author_user_id: ctx.userId,
      rating: parsed.data.rating,
      title: cleanTitle,
      body: cleanBody,
      status: "pending",
      moderated_by: null,
    })
    .select("id, profile_id, rating, title, body, status, created_at, updated_at")
    .single();

  if (insErr || !inserted) {
    if (insErr?.code === "42501") {
      return NextResponse.json(
        { error: "Profile owners cannot review their own profile." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Failed to submit profile review." }, { status: 500 });
  }

  try {
    await dispatchNotification({
      userId: targetProfile.owner_user_id,
      profileId: id,
      type: "profile_review_pending",
      title: "New Paid-Member Review Submitted",
      message: `A paid member submitted a ${parsed.data.rating}-star review for "${targetProfile.display_name}". It is pending admin moderation.`,
      actionUrl: `/profiles/${targetProfile.slug}#reviews`,
    });
  } catch {
    // Non-fatal notification dispatch failure
  }

  return NextResponse.json(
    {
      ok: true,
      review: inserted as PublicProfileReview,
      message: "Your review has been submitted and is pending admin moderation.",
    },
    { status: 201 }
  );
}
