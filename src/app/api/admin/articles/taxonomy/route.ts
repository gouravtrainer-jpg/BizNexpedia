import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { slugifyArticleTitle } from "@/lib/workflows/article-status-machine";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const taxonomySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("create_category"),
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional().default(""),
    parentId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("create_tag"),
    name: z.string().trim().min(2).max(50),
  }),
  z.object({
    kind: z.literal("approve_author"),
    email: z.string().trim().email(),
    displayName: z.string().trim().min(2).max(120),
    credentials: z.string().trim().max(180).optional().default(""),
    bio: z.string().trim().max(600).optional().default(""),
  }),
  z.object({
    kind: z.literal("toggle_author"),
    authorId: z.string().uuid(),
    isApproved: z.boolean(),
  }),
  z.object({
    kind: z.literal("update_config"),
    allowApprovedAuthors: z.boolean(),
    commentModerationMode: z.enum(["immediate", "pre_moderated"]),
    reviewModerationMode: z.enum(["immediate", "pre_moderated"]),
  }),
  z.object({
    kind: z.literal("update_monetization"),
    authorPlanEnabled: z.boolean(),
    authorPlanAmountPaise: z.number().int().min(0).max(50_000_000),
    authorPlanValidityDays: z.number().int().min(1).max(3650),
    gracePeriodDays: z.number().int().min(0).max(90),
    maxImagesPerArticle: z.number().int().min(1).max(50),
    maxImageSizeBytes: z.number().int().min(102_400).max(20_971_520),
    maxAuthorStorageBytes: z.number().int().min(1_048_576).max(10_737_418_240),
    requirePaidForAuthorUploads: z.boolean(),
  }),
]);

async function getTaxDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:articles:taxonomy:${auth.ctx.userId}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = taxonomySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const db = await getTaxDb();

  if (input.kind === "create_category") {
    const slug = slugifyArticleTitle(input.name);
    const { data, error } = await db
      .from("article_categories")
      .insert({
        slug,
        name: input.name,
        description: input.description,
        parent_id: input.parentId ?? null,
        is_active: true,
      })
      .select("*")
      .single();
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Create category failed:", error);
      return NextResponse.json(
        {
          error:
            error.code === "23505"
              ? "An article category with this slug already exists."
              : "Failed to create article category.",
        },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
    return NextResponse.json({ category: data }, { status: 201 });
  }

  if (input.kind === "create_tag") {
    const slug = slugifyArticleTitle(input.name);
    const { data, error } = await db
      .from("article_tags")
      .insert({ slug, name: input.name })
      .select("*")
      .single();
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Create tag failed:", error);
      return NextResponse.json(
        {
          error:
            error.code === "23505"
              ? "An article tag with this name already exists."
              : "Failed to create article tag.",
        },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
    return NextResponse.json({ tag: data }, { status: 201 });
  }

  if (input.kind === "approve_author") {
    const { data: userRow } = await db
      .from("user_profiles")
      .select("id, full_name, avatar_url")
      .eq("email", input.email.toLowerCase())
      .maybeSingle();
    if (!userRow) {
      return NextResponse.json({ error: "Registered user with this email was not found." }, { status: 404 });
    }
    const slug = slugifyArticleTitle(input.displayName || userRow.full_name, userRow.id.slice(0, 6));
    const { data, error } = await db
      .from("article_authors")
      .upsert(
        {
          user_id: userRow.id,
          slug,
          display_name: input.displayName || userRow.full_name,
          credentials: input.credentials,
          bio: input.bio,
          avatar_url: userRow.avatar_url ?? "",
          is_approved_author: true,
          status: "approved",
          approved_by: auth.ctx.userId,
        },
        { onConflict: "user_id" }
      )
      .select("*")
      .single();
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Approve author failed:", error);
      return NextResponse.json({ error: "Failed to approve article author." }, { status: 500 });
    }
    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "article.author.approved",
      entityType: "article_authors",
      entityId: data.id,
      details: { email: input.email },
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ author: data }, { status: 201 });
  }

  if (input.kind === "toggle_author") {
    const { error } = await db
      .from("article_authors")
      .update({ is_approved_author: input.isApproved })
      .eq("id", input.authorId);
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Toggle author failed:", error);
      return NextResponse.json({ error: "Failed to update author status." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (input.kind === "update_config") {
    const { error } = await db.from("admin_settings").upsert(
      {
        setting_key: "article_module_config",
        setting_value: {
          allow_approved_authors: input.allowApprovedAuthors,
          comment_moderation_mode: input.commentModerationMode,
          review_moderation_mode: input.reviewModerationMode,
        },
        is_public: true,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Update config failed:", error);
      return NextResponse.json(
        { error: "Failed to save article module configuration." },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (input.kind === "update_monetization") {
    const { error } = await db.from("admin_settings").upsert(
      {
        setting_key: "article_monetization_config",
        setting_value: {
          author_plan_enabled: input.authorPlanEnabled,
          author_plan_amount_paise: input.authorPlanAmountPaise,
          author_plan_validity_days: input.authorPlanValidityDays,
          grace_period_days: input.gracePeriodDays,
          max_images_per_article: input.maxImagesPerArticle,
          max_image_size_bytes: input.maxImageSizeBytes,
          max_author_storage_bytes: input.maxAuthorStorageBytes,
          require_paid_for_author_uploads: input.requirePaidForAuthorUploads,
        },
        is_public: true,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );
    if (error) {
      console.error("[POST /api/admin/articles/taxonomy] Update monetization failed:", error);
      return NextResponse.json(
        { error: "Failed to save article monetization configuration." },
        { status: 500 }
      );
    }
    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "article.monetization.updated",
      entityType: "admin_settings",
      entityId: "article_monetization_config",
      details: input,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }
  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind");
  const id = searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const db = await getTaxDb();
  if (kind === "tag") {
    await db.from("article_tags").delete().eq("id", id);
    return NextResponse.json({ ok: true });
  }
  if (kind === "category") {
    await db.from("article_categories").update({ is_active: false }).eq("id", id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported delete kind" }, { status: 400 });
}
