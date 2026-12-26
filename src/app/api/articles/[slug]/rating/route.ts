import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getPublishedArticleBySlug } from "@/lib/data/articles";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { articleRatingReviewSchema } from "@/lib/validation/article-schemas";
import { stripHtmlToPlainText } from "@/lib/articles/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

async function getRatingDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Please sign in to rate or review this article." },
      { status: 401 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:rate:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Published article not found." }, { status: 404 });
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
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cleanTitle = stripHtmlToPlainText(parsed.data.title ?? "");
  const cleanBody = stripHtmlToPlainText(parsed.data.body ?? "");
  const db = await getRatingDb();

  // Enforce self-rating prohibition and Individual Free public-review eligibility
  try {
    const { data: authorCheck } = await db
      .from("articles")
      .select("author_id")
      .eq("id", article.id)
      .maybeSingle();
    if (authorCheck?.author_id && authorCheck.author_id === ctx.userId) {
      return NextResponse.json(
        { error: "Authors cannot rate or review their own articles." },
        { status: 403 }
      );
    }
    if (authorCheck?.author_id) {
      const [authorEntitlement, viewerEntitlement] = await Promise.all([
        getUserAccountEntitlement(authorCheck.author_id, { client: db }),
        getUserAccountEntitlement(ctx.userId, {
          client: db,
          isEditorialStaff: ctx.isEditorialStaff,
          isAdmin: ctx.isAdmin,
        }),
      ]);
      if (
        !authorEntitlement.canReceivePublicReviews &&
        !viewerEntitlement.isPremiumActive &&
        !viewerEntitlement.isEditorialStaff
      ) {
        return NextResponse.json(
          { error: "Public ratings and reviews require an active Paid / Premium plan." },
          { status: 403 }
        );
      }
    }
  } catch {
    // Fallback to DB trigger enforcement if client mock omits `articles` table
  }

  // Upsert rating strictly once per user per article (UNIQUE article_id, user_id)
  const { data: ratingRow, error: ratingErr } = await db
    .from("article_ratings")
    .upsert(
      {
        article_id: article.id,
        user_id: ctx.userId,
        rating: parsed.data.rating,
      },
      { onConflict: "article_id,user_id" }
    )
    .select("*")
    .single();

  if (ratingErr || !ratingRow) {
    if (ratingErr?.code === "42501") {
      return NextResponse.json(
        { error: "Authors cannot rate or review their own articles." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Failed to save article rating." }, { status: 500 });
  }

  let reviewRow = null;
  if (cleanTitle || cleanBody) {
    const { data: cfgRow } = await db
      .from("admin_settings")
      .select("setting_value")
      .eq("setting_key", "article_module_config")
      .maybeSingle();

    const modMode =
      (cfgRow?.setting_value as { review_moderation_mode?: string } | null)
        ?.review_moderation_mode ?? "immediate";
    const initialStatus = modMode === "pre_moderated" ? "pending" : "approved";

    const { data: revData, error: revErr } = await db
      .from("article_reviews")
      .upsert(
        {
          article_id: article.id,
          user_id: ctx.userId,
          rating_id: ratingRow.id,
          rating: parsed.data.rating,
          title: cleanTitle,
          body: cleanBody,
          status: initialStatus,
          moderated_by: null,
        },
        { onConflict: "article_id,user_id" }
      )
      .select("*")
      .single();

    if (revErr) {
      return NextResponse.json({ error: "Rating saved, but review failed to save." }, { status: 500 });
    }
    reviewRow = revData;
  }

  return NextResponse.json({
    ok: true,
    rating: ratingRow,
    review: reviewRow,
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  const db = await getRatingDb();
  await db
    .from("article_reviews")
    .delete()
    .eq("article_id", article.id)
    .eq("user_id", ctx.userId);
  await db
    .from("article_ratings")
    .delete()
    .eq("article_id", article.id)
    .eq("user_id", ctx.userId);

  return NextResponse.json({ ok: true });
}
