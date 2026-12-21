import { redirect } from "next/navigation";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getArticleMonetizationConfig } from "@/lib/articles/entitlements";
import { ArticleTaxonomyManager } from "@/components/admin/articles/article-taxonomy-manager";
import type { ArticleAuthorRecord, ArticleCategory, ArticleTag } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminArticleCategoriesPage() {
  const ctx = await requireEditorialOrAdminUser();
  if (!ctx.isAdmin) {
    redirect("/admin");
  }

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [{ data: categories }, { data: tags }, { data: authors }, { data: configRow }, monetizationCfg] =
    await Promise.all([
      db.from("article_categories").select("*").eq("is_active", true).order("sort_order"),
      db.from("article_tags").select("*").order("name"),
      db.from("article_authors").select("*").order("created_at", { ascending: false }),
      db
        .from("admin_settings")
        .select("setting_value")
        .eq("setting_key", "article_module_config")
        .maybeSingle(),
      getArticleMonetizationConfig(db),
    ]);

  const rawCfg = (configRow?.setting_value ?? {}) as {
    allow_approved_authors?: boolean;
    comment_moderation_mode?: "immediate" | "pre_moderated";
    review_moderation_mode?: "immediate" | "pre_moderated";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Article Categories, Tags & Author Permissions
        </h1>
        <p className="text-sm text-slate-600">
          Configure editorial taxonomy, approve external authors, and choose comment/review moderation mode.
        </p>
      </div>

      <ArticleTaxonomyManager
        categories={(categories as ArticleCategory[]) ?? []}
        tags={(tags as ArticleTag[]) ?? []}
        authors={(authors as ArticleAuthorRecord[]) ?? []}
        initialConfig={{
          allow_approved_authors: rawCfg.allow_approved_authors ?? true,
          comment_moderation_mode: rawCfg.comment_moderation_mode ?? "immediate",
          review_moderation_mode: rawCfg.review_moderation_mode ?? "immediate",
        }}
        initialMonetization={monetizationCfg}
      />
    </div>
  );
}
