import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { deleteArticleSecurely } from "@/lib/articles/delete-article";
import { getPublishedArticleBySlug } from "@/lib/data/articles";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getArticleMutationDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }
  return NextResponse.json({ article });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { slug: id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`articles:delete:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const db = await getArticleMutationDb();
  const actorRole = ctx.isAdmin ? (ctx.roles[0] ?? "admin") : "author";

  const result = await deleteArticleSecurely({
    db,
    articleId: id,
    actorUserId: ctx.userId,
    actorRole,
    isAdmin: ctx.isAdmin,
    ipAddress: ip,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Unable to delete article." },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    deletedId: result.deletedId,
    cleanedMediaCount: result.cleanedMediaCount ?? 0,
  });
}
