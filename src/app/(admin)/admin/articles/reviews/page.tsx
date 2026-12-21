import { redirect } from "next/navigation";
import { Star } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArticleModerationControls } from "@/components/admin/articles/article-moderation-controls";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminArticleReviewsPage() {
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

  const { data: reviews } = await db
    .from("article_reviews")
    .select(
      "*, article:articles(title, slug), reviewer:user_profiles!article_reviews_user_id_fkey(full_name, email)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Article Reviews Moderation
        </h1>
        <p className="text-sm text-slate-600">
          Review, approve, hide, or remove user-submitted article reviews.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Star className="h-4 w-4 text-gold-500" />
            {(reviews ?? []).length} Written Review(s)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(reviews ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No written reviews yet.</p>
          ) : (
            (reviews ?? []).map((r) => {
              const art = Array.isArray(r.article) ? r.article[0] : r.article;
              const usr = Array.isArray(r.reviewer) ? r.reviewer[0] : r.reviewer;
              return (
                <div key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {(usr as { full_name?: string } | null)?.full_name || "Member"} · {r.rating}/5★
                      </p>
                      <p className="text-xs text-slate-500">
                        Article: {(art as { title?: string } | null)?.title || r.article_id} ·{" "}
                        {formatIstDateTime(r.created_at, true)}
                      </p>
                    </div>
                    <Badge variant={r.status === "approved" ? "success" : "warning"}>
                      {r.status}
                    </Badge>
                  </div>
                  {r.title && <p className="text-sm font-medium text-navy-800">{r.title}</p>}
                  {r.body && <p className="text-sm text-slate-700">{r.body}</p>}
                  <ArticleModerationControls kind="review" itemId={r.id} />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
