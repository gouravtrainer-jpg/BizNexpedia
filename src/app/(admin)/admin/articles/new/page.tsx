import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { getActiveArticleCategories, getArticleTags } from "@/lib/data/articles";
import { ArticleEditorForm } from "@/components/admin/articles/article-editor-form";

export const dynamic = "force-dynamic";

export default async function AdminCreateArticlePage() {
  const ctx = await requireEditorialOrAdminUser();
  const [categories, tags] = await Promise.all([
    getActiveArticleCategories(),
    getArticleTags(),
  ]);

  return (
    <ArticleEditorForm
      categories={categories}
      tags={tags}
      isEditorialStaff={ctx.isEditorialStaff}
      isAdmin={ctx.isAdmin}
    />
  );
}
