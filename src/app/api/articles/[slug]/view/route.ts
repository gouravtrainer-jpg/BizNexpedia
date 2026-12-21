import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isLikelyBotUserAgent } from "@/lib/articles/sanitize";
import { getPublishedArticleBySlug } from "@/lib/data/articles";
import { isSupabaseConfigured } from "@/lib/utils";

const viewSchema = z.object({
  readDurationSeconds: z.number().int().min(0).max(14400).optional().default(0),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ ok: true });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:view:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = viewSchema.safeParse(body);
  const readSeconds = parsed.success ? parsed.data.readDurationSeconds : 0;

  const ua = request.headers.get("user-agent") ?? "";
  const isBot = isLikelyBotUserAgent(ua);
  const viewerHash = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);

  const admin = createAdminClient();
  const { data: recorded, error } = await admin.rpc("record_article_view", {
    p_article_id: article.id,
    p_viewer_hash: viewerHash,
    p_is_bot: isBot,
    p_read_seconds: readSeconds,
    p_referrer: request.headers.get("referer") ?? "",
    p_user_agent: ua,
  });

  if (error) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: Boolean(recorded), isBot });
}
