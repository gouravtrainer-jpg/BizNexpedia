import Link from "next/link";
import { Pencil } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import {
  getActiveArticleCategories,
  getArticleTags,
} from "@/lib/data/articles";
import { getAuthorMediaEntitlement } from "@/lib/articles/entitlements";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ArticleEditorForm } from "@/components/admin/articles/article-editor-form";
import { AuthorApplicationCard } from "@/components/articles/author-workspace-panels";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditorialStatusBadge, PublicationStatusBadge } from "@/components/shared/status-badges";
import type { ArticleRecord, AuthorApplicationRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorAuthorArticlesPage() {
  const ctx = await requireAuthenticatedUser();
  let db;
  try {
    db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
  } catch {
    db = await createClient();
  }

  const [accountEntitlement, mediaEntitlement, { data: myArticles }, { data: latestApp }, categories, tags] =
    await Promise.all([
      getUserAccountEntitlement(ctx.userId, {
        client: db,
        isEditorialStaff: ctx.isEditorialStaff,
        isAdmin: ctx.isAdmin,
      }),
      getAuthorMediaEntitlement(ctx.userId, ctx.isEditorialStaff, db),
      db
        .from("articles")
        .select("*")
        .eq("author_id", ctx.userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      db
        .from("author_applications")
        .select("*")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      getActiveArticleCategories(),
      getArticleTags(),
    ]);

  if (accountEntitlement.isSuspendedAuthor) {
    return (
      <Card className="border-red-200 bg-red-50">
        <CardHeader>
          <CardTitle className="text-base text-red-900">
            Article Authoring Privileges Suspended
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-red-800">
          Your article authoring access is currently suspended. Contact editorial administration for assistance.
        </CardContent>
      </Card>
    );
  }

  const list = (myArticles as ArticleRecord[]) ?? [];
  const canUpload = ctx.isEditorialStaff ? true : mediaEntitlement.canUploadMedia;
  const uploadReason = canUpload
    ? null
    : mediaEntitlement.uploadDenialReason ||
      (!accountEntitlement.canUploadArticleImages
        ? "Additional article image uploads require an active Premium subscription."
        : "Approved author privileges are required before uploading article images.");
  const submitReason = !accountEntitlement.canSubmitArticle
    ? "Individual Free accounts can save article drafts. Upgrade to Individual Premium (₹299/year) to submit articles for editorial review."
    : null;

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-base">
              Account Plan: {accountEntitlement.planLabel}
            </CardTitle>
            <p className="mt-1 text-xs text-slate-600">
              {accountEntitlement.canSubmitArticle
                ? "You can create, save drafts, and submit articles for editorial review. Publication requires editor/admin approval."
                : "Individual Free accounts can create and save drafts. Upgrade to Individual Premium (₹299/year) to submit articles for review."}
            </p>
          </div>
          {!accountEntitlement.isPremiumActive && (
            <Button asChild size="sm" variant="royal">
              <Link href="/dashboard/billing">Manage Subscription</Link>
            </Button>
          )}
        </CardHeader>
      </Card>

      {!mediaEntitlement.canAuthorArticles && !ctx.isEditorialStaff && (
        <AuthorApplicationCard
          userEmail={ctx.email}
          defaultName={ctx.profile?.full_name || ""}
          entitlement={mediaEntitlement}
          latestApplication={(latestApp as AuthorApplicationRecord | null) ?? null}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            My Submitted &amp; Draft Articles ({list.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {list.length === 0 ? (
            <p className="text-sm text-slate-500">You have not created any articles yet.</p>
          ) : (
            list.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy-900">{a.title}</p>
                  <p className="font-mono text-xs text-slate-500">/{a.slug}</p>
                  {a.editorial_status === "changes_requested" && a.editor_notes && (
                    <p className="mt-1 text-xs font-medium text-amber-800">
                      Correction note: {a.editor_notes}
                    </p>
                  )}
                  {a.editorial_status === "rejected" && a.rejected_reason && (
                    <p className="mt-1 text-xs font-medium text-red-800">
                      Rejection reason: {a.rejected_reason}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <EditorialStatusBadge status={a.editorial_status} />
                  <PublicationStatusBadge status={a.publication_status} />
                  <Button asChild size="sm" variant="outline" className="h-7 px-2.5 text-xs">
                    <Link href={`/dashboard/articles/${a.id}/edit`}>
                      <Pencil className="h-3 w-3" />
                      {a.editorial_status === "draft" || a.editorial_status === "changes_requested"
                        ? "Edit"
                        : "View"}
                    </Link>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <ArticleEditorForm
        categories={categories}
        tags={tags}
        isEditorialStaff={ctx.isEditorialStaff}
        isAdmin={ctx.isAdmin}
        canSubmitArticle={accountEntitlement.canSubmitArticle}
        submitDenialReason={submitReason}
        canUploadMedia={canUpload}
        uploadDenialReason={uploadReason}
        maxImagesPerArticle={accountEntitlement.maxImagesPerArticle}
      />
    </div>
  );
}
