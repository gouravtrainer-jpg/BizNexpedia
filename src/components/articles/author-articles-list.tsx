"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Pencil } from "lucide-react";
import { DeleteArticleDialog } from "@/components/articles/delete-article-dialog";
import {
  EditorialStatusBadge,
  PublicationStatusBadge,
} from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ArticleRecord } from "@/types/database";

export function AuthorArticlesList({
  initialArticles,
  currentUserId,
  isAdmin = false,
}: {
  initialArticles: ArticleRecord[];
  currentUserId: string;
  isAdmin?: boolean;
}) {
  const [articles, setArticles] = useState<ArticleRecord[]>(initialArticles);
  const [deletedMessage, setDeletedMessage] = useState<string | null>(null);

  useEffect(() => {
    setArticles(initialArticles);
  }, [initialArticles]);

  const draftCount = articles.filter((a) => a.editorial_status === "draft").length;
  const submittedCount = articles.filter((a) =>
    ["submitted", "under_review"].includes(a.editorial_status)
  ).length;
  const publishedCount = articles.filter(
    (a) => a.publication_status === "published"
  ).length;

  function handleDeleted(articleId: string, deletedTitle: string) {
    setArticles((prev) => prev.filter((item) => item.id !== articleId));
    setDeletedMessage(
      `Article "${deletedTitle}" has been deleted and removed from public visibility.`
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <CardTitle className="text-base">
          My Submitted &amp; Draft Articles ({articles.length})
        </CardTitle>
        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          <span>Drafts: {draftCount}</span>
          <span>·</span>
          <span>In Review: {submittedCount}</span>
          <span>·</span>
          <span>Published: {publishedCount}</span>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {deletedMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{deletedMessage}</span>
          </div>
        )}

        {articles.length === 0 ? (
          <p className="text-sm text-slate-500">
            You have not created any articles yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {articles.map((a) => {
              const canDelete = a.author_id === currentUserId || isAdmin;
              return (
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
                        {a.editorial_status === "draft" ||
                        a.editorial_status === "changes_requested"
                          ? "Edit"
                          : "View"}
                      </Link>
                    </Button>
                    {canDelete && (
                      <DeleteArticleDialog
                        articleId={a.id}
                        title={a.title}
                        slug={a.slug}
                        editorialStatus={a.editorial_status}
                        publicationStatus={a.publication_status}
                        buttonLabel="Delete Article"
                        buttonClassName="h-7 border-red-200 px-2.5 text-xs text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
                        onDeleted={handleDeleted}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
