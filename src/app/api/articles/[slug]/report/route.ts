import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getPublishedArticleBySlug } from "@/lib/data/articles";
import { articleReportSchema } from "@/lib/validation/article-schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

async function getReportDb() {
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
      { error: "Please sign in to report an article." },
      { status: 401 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:report-page:${ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many reports submitted." }, { status: 429 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Published article not found." }, { status: 404 });
  }

  const parsed = articleReportSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report details" }, { status: 400 });
  }

  const db = await getReportDb();
  const { error } = await db.from("article_reports").insert({
    article_id: article.id,
    reporter_user_id: ctx.userId,
    reason: parsed.data.reason,
    details: parsed.data.details ?? "",
    status: "open",
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "You have already reported this article." },
        { status: 409 }
      );
    }
    console.error("[POST /api/articles/[slug]/report] Insert failed:", error);
    return NextResponse.json({ error: "Could not submit article report." }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
