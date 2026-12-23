import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getActiveArticleCategories, getArticleTags } from "@/lib/data/articles";
import { ArticleEditorForm } from "@/components/admin/articles/article-editor-form";
import { RevisionRestoreButton } from "@/components/admin/articles/revision-restore-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstDateTime } from "@/lib/india/constants";
import type { ArticleMediaRecord, ArticleRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminEditArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireEditorialOrAdminUser();

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [{ data: article }, { data: tagRels }, { data: mediaRows }, { data: revisions }, { data: events }, categories, tags] =
    await Promise.all([
      db.from("articles").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
      db.from("article_tag_relations").select("tag_id").eq("article_id", id),
      db
        .from("article_media")
        .select("*")
        .eq("article_id", id)
        .eq("is_deleted", false)
        .order("sort_order"),
      db.from("article_revisions").select("id, revision_number, reason, created_at").eq("article_id", id).order("revision_number", { ascending: false }),
      db.from("article_events").select("*").eq("article_id", id).order("created_at", { ascending: false }),
      getActiveArticleCategories(),
      getArticleTags(),
    ]);

  if (!article) {
    notFound();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/articles"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Management
        </Link>
        <Button asChild variant="royal" size="sm">
          <Link href={`/admin/articles/${id}`}>
            <ShieldCheck className="h-3.5 w-3.5" /> Open Editorial Review Console
          </Link>
        </Button>
      </div>
      <ArticleEditorForm
        categories={categories}
        tags={tags}
        initialArticle={article as ArticleRecord}
        initialTagIds={(tagRels ?? []).map((r) => r.tag_id)}
        initialMedia={(mediaRows as ArticleMediaRecord[]) ?? []}
        isEditorialStaff={ctx.isEditorialStaff}
        isAdmin={ctx.isAdmin}
        canDeleteArticle={ctx.isAdmin}
        deleteRedirectHref="/admin/articles"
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
                    canRestore={ctx.isEditorialStaff}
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
