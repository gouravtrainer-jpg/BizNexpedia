import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getActiveArticleCategories, getArticleTags } from "@/lib/data/articles";
import { getAuthorMediaEntitlement } from "@/lib/articles/entitlements";
import { isRazorpayConfigured } from "@/lib/razorpay/client";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ArticleEditorForm } from "@/components/admin/articles/article-editor-form";
import { RevisionRestoreButton } from "@/components/admin/articles/revision-restore-button";
import { AuthorSubscriptionAndQuotaCard } from "@/components/articles/author-workspace-panels";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstDateTime } from "@/lib/india/constants";
import type { ArticleMediaRecord, ArticleRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorEditArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAuthenticatedUser();

  let db;
  try {
    db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
  } catch {
    db = await createClient();
  }

  const [accountEntitlement, entitlement] = await Promise.all([
    getUserAccountEntitlement(ctx.userId, {
      client: db,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
    }),
    getAuthorMediaEntitlement(ctx.userId, ctx.isEditorialStaff, db),
  ]);
  if (accountEntitlement.isSuspendedAuthor) {
    redirect("/dashboard/articles");
  }

  const [
    { data: article },
    { data: tagRels },
    { data: mediaRows },
    { data: revisions },
    { data: events },
    categories,
    tags,
  ] = await Promise.all([
    db.from("articles").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    db.from("article_tag_relations").select("tag_id").eq("article_id", id),
    db
      .from("article_media")
      .select("*")
      .eq("article_id", id)
      .eq("is_deleted", false)
      .order("sort_order"),
    db
      .from("article_revisions")
      .select("id, revision_number, reason, created_at")
      .eq("article_id", id)
      .order("revision_number", { ascending: false }),
    db
      .from("article_events")
      .select("*")
      .eq("article_id", id)
      .order("created_at", { ascending: false }),
    getActiveArticleCategories(),
    getArticleTags(),
  ]);

  if (!article) {
    notFound();
  }

  if (!ctx.isEditorialStaff && article.author_id !== ctx.userId) {
    redirect("/dashboard/articles");
  }

  const canRestore =
    ctx.isEditorialStaff ||
    article.editorial_status === "draft" ||
    article.editorial_status === "changes_requested";

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/articles"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Workspace
      </Link>

      <AuthorSubscriptionAndQuotaCard
        userEmail={ctx.email}
        entitlement={entitlement}
        razorpayEnabled={isRazorpayConfigured()}
      />

      <ArticleEditorForm
        categories={categories}
        tags={tags}
        initialArticle={article as ArticleRecord}
        initialTagIds={(tagRels ?? []).map((r) => r.tag_id)}
        initialMedia={(mediaRows as ArticleMediaRecord[]) ?? []}
        isEditorialStaff={ctx.isEditorialStaff}
        isAdmin={ctx.isAdmin}
        canDeleteArticle={article.author_id === ctx.userId || ctx.isAdmin}
        deleteRedirectHref="/dashboard/articles"
        canSubmitArticle={accountEntitlement.canSubmitArticle}
        submitDenialReason={
          accountEntitlement.canSubmitArticle
            ? null
            : "Individual Free accounts can save drafts. Upgrade to Individual Premium (₹299/year) to submit for editorial review."
        }
        canUploadMedia={ctx.isEditorialStaff ? true : entitlement.canUploadMedia}
        uploadDenialReason={
          ctx.isEditorialStaff || entitlement.canUploadMedia
            ? null
            : entitlement.uploadDenialReason ||
              "Additional article image uploads require approved author privileges and an active Premium subscription."
        }
        maxImagesPerArticle={accountEntitlement.maxImagesPerArticle}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Editorial Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(events ?? []).length === 0 ? (
              <p className="text-slate-500">No workflow events recorded yet.</p>
            ) : (
              (events ?? []).map((ev) => (
                <div key={ev.id} className="border-l-2 border-royal-300 pl-3">
                  <p className="font-semibold text-navy-900">
                    {ev.event_type.replace(/_/g, " ")} ({ev.actor_role})
                  </p>
                  {ev.note && <p className="text-slate-600">{ev.note}</p>}
                  <p className="text-slate-400">{formatIstDateTime(ev.created_at, true)}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Saved Revisions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(revisions ?? []).length === 0 ? (
              <p className="text-slate-500">Revisions are saved automatically on edits.</p>
            ) : (
              (revisions ?? []).map((rev) => (
                <div key={rev.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 p-2">
                  <div>
                    <p className="font-semibold text-navy-900">
                      Revision #{rev.revision_number} ({rev.reason})
                    </p>
                    <p className="text-slate-500">{formatIstDateTime(rev.created_at, true)}</p>
                  </div>
                  <RevisionRestoreButton
                    articleId={id}
                    revisionId={rev.id}
                    revisionNumber={rev.revision_number}
                    canRestore={canRestore}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
