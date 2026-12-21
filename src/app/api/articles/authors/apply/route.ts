import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { authorApplicationSchema } from "@/lib/validation/article-schemas";
import { getAuthorMediaEntitlement } from "@/lib/articles/entitlements";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

async function getAppDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getAppDb();
  const [entitlement, { data: applications }] = await Promise.all([
    getAuthorMediaEntitlement(ctx.userId, ctx.isEditorialStaff, db),
    db
      .from("author_applications")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  return NextResponse.json({
    entitlement,
    applications: applications ?? [],
  });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:author-apply:${ctx.userId}:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many application requests." }, { status: 429 });
  }

  const parsed = authorApplicationSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid author application." },
      { status: 400 }
    );
  }

  const db = await getAppDb();

  const { data: existingAuthor } = await db
    .from("article_authors")
    .select("id, is_approved_author, status")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (existingAuthor?.is_approved_author && existingAuthor.status === "approved") {
    return NextResponse.json(
      { error: "Your account is already an approved author." },
      { status: 409 }
    );
  }

  const { data: activeApp } = await db
    .from("author_applications")
    .select("id, status")
    .eq("user_id", ctx.userId)
    .in("status", ["pending", "more_info_required"])
    .maybeSingle();

  let application;
  if (activeApp) {
    if (activeApp.status === "pending") {
      return NextResponse.json(
        { error: "You already have an author application pending editorial review." },
        { status: 409 }
      );
    }
    const { data: updated, error } = await db
      .from("author_applications")
      .update({
        full_name: parsed.data.fullName,
        writing_interests: parsed.data.writingInterests,
        areas_of_expertise: parsed.data.areasOfExpertise,
        short_bio: parsed.data.shortBio,
        portfolio_links: parsed.data.portfolioLinks,
        status: "pending",
        reviewer_id: null,
        reviewed_at: null,
      })
      .eq("id", activeApp.id)
      .select("*")
      .single();
    if (error || !updated) {
      return NextResponse.json({ error: "Failed to update author application." }, { status: 500 });
    }
    application = updated;
  } else {
    const { data: created, error } = await db
      .from("author_applications")
      .insert({
        user_id: ctx.userId,
        full_name: parsed.data.fullName,
        writing_interests: parsed.data.writingInterests,
        areas_of_expertise: parsed.data.areasOfExpertise,
        short_bio: parsed.data.shortBio,
        portfolio_links: parsed.data.portfolioLinks,
        status: "pending",
      })
      .select("*")
      .single();
    if (error || !created) {
      console.error("[POST /api/articles/authors/apply] Insert failed:", error);
      return NextResponse.json({ error: "Failed to submit author application." }, { status: 500 });
    }
    application = created;
  }

  await dispatchNotification({
    userId: ctx.userId,
    type: "author_application_submitted",
    title: "Author Application Received",
    message:
      "Thank you for applying to write on BizNexpedia. Our editorial team will review your writing profile.",
    actionUrl: "/dashboard/articles",
    recipientEmail: ctx.email,
  });

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "article.author_application.submitted",
    entityType: "author_application",
    entityId: application.id,
    ipAddress: ip,
  });

  return NextResponse.json({ application }, { status: activeApp ? 200 : 201 });
}
