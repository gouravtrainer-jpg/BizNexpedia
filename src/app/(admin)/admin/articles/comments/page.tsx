import { redirect } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArticleModerationControls } from "@/components/admin/articles/article-moderation-controls";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminArticleCommentsPage() {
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

  const [{ data: comments }, { data: reports }] = await Promise.all([
    db
      .from("article_comments")
      .select(
        "*, article:articles(title, slug), commenter:user_profiles!article_comments_user_id_fkey(full_name, email)"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("article_comment_reports")
      .select("*")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const openReportMap = new Map<string, number>();
  for (const r of reports ?? []) {
    openReportMap.set(r.comment_id, (openReportMap.get(r.comment_id) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Article Comments & Reports Moderation
        </h1>
        <p className="text-sm text-slate-600">
          Approve, hide, reject, or remove comments and resolve reader abuse reports.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-royal-600" />
            {(comments ?? []).length} Comment(s) · {(reports ?? []).length} Open Report(s)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(comments ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No comments yet.</p>
          ) : (
            (comments ?? []).map((c) => {
              const art = Array.isArray(c.article) ? c.article[0] : c.article;
              const usr = Array.isArray(c.commenter) ? c.commenter[0] : c.commenter;
              const reportCount = openReportMap.get(c.id) ?? 0;

              return (
                <div key={c.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {(usr as { full_name?: string } | null)?.full_name || "User"}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({(usr as { email?: string } | null)?.email})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        On: {(art as { title?: string } | null)?.title || c.article_id} ·{" "}
                        {formatIstDateTime(c.created_at, true)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {reportCount > 0 && (
                        <Badge variant="danger">{reportCount} Report(s)</Badge>
                      )}
                      <Badge variant={c.status === "approved" ? "success" : "warning"}>
                        {c.is_deleted ? "deleted" : c.status}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-sm text-slate-700">{c.body}</p>
                  <ArticleModerationControls kind="comment" itemId={c.id} />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
