import { redirect } from "next/navigation";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArticleAnalyticsCharts } from "@/components/admin/articles/article-analytics-charts";

export const dynamic = "force-dynamic";

export default async function AdminArticleAnalyticsPage() {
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

  const [{ data: articles }, { data: views }, { data: categories }] = await Promise.all([
    db
      .from("articles")
      .select(
        "id, title, slug, editorial_status, publication_status, category_id, view_count, rating_average, rating_count, review_count, comment_count"
      )
      .is("deleted_at", null),
    db
      .from("article_views")
      .select("article_id, is_bot, read_duration_seconds, created_at")
      .eq("is_bot", false)
      .order("created_at", { ascending: false })
      .limit(2000),
    db.from("article_categories").select("id, name"),
  ]);

  const list = articles ?? [];
  const totalArticles = list.length;
  const publishedArticles = list.filter((a) => a.publication_status === "published").length;
  const draftArticles = list.filter((a) => a.editorial_status === "draft").length;
  const totalViews = list.reduce((s, a) => s + Number(a.view_count || 0), 0);
  const totalReviews = list.reduce((s, a) => s + Number(a.review_count || 0), 0);
  const totalComments = list.reduce((s, a) => s + Number(a.comment_count || 0), 0);

  const ratedArticles = list.filter((a) => Number(a.rating_count || 0) > 0);
  const avgRating =
    ratedArticles.length > 0
      ? ratedArticles.reduce((s, a) => s + Number(a.rating_average || 0), 0) /
        ratedArticles.length
      : 0;

  const durationEntries = (views ?? []).filter((v) => Number(v.read_duration_seconds || 0) > 0);
  const avgReadSeconds =
    durationEntries.length > 0
      ? Math.round(
          durationEntries.reduce((s, v) => s + Number(v.read_duration_seconds || 0), 0) /
            durationEntries.length
        )
      : 0;

  // Daily aggregation
  const dailyMap = new Map<string, { views: number; durSum: number; durCount: number }>();
  for (const v of views ?? []) {
    const day = String(v.created_at).slice(0, 10);
    const cur = dailyMap.get(day) ?? { views: 0, durSum: 0, durCount: 0 };
    if (Number(v.read_duration_seconds || 0) === 0) {
      cur.views += 1;
    } else {
      cur.durSum += Number(v.read_duration_seconds || 0);
      cur.durCount += 1;
    }
    dailyMap.set(day, cur);
  }

  const dailyTraffic = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, stats]) => ({
      date,
      views: stats.views,
      avgReadSeconds: stats.durCount > 0 ? Math.round(stats.durSum / stats.durCount) : 0,
    }));

  const catNameMap = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const catAgg = new Map<string, { count: number; views: number }>();
  for (const a of list) {
    const name = (a.category_id && catNameMap.get(a.category_id)) || "Uncategorized";
    const cur = catAgg.get(name) ?? { count: 0, views: 0 };
    cur.count += 1;
    cur.views += Number(a.view_count || 0);
    catAgg.set(name, cur);
  }
  const categoryStats = Array.from(catAgg.entries()).map(([name, val]) => ({
    name,
    ...val,
  }));

  const mostRead = [...list].sort((a, b) => Number(b.view_count) - Number(a.view_count)).slice(0, 5);
  const mostDiscussed = [...list]
    .sort((a, b) => Number(b.comment_count) - Number(a.comment_count))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Article & Knowledge Analytics
        </h1>
        <p className="text-sm text-slate-600">
          Private administrator metrics: readership, engagement, reading duration, and discussion activity.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Articles", value: totalArticles },
          { label: "Published", value: publishedArticles },
          { label: "Drafts", value: draftArticles },
          { label: "Total Views", value: totalViews },
          { label: "Avg Rating", value: avgRating > 0 ? avgRating.toFixed(2) : "—" },
          { label: "Avg Read Time", value: avgReadSeconds > 0 ? `${avgReadSeconds}s` : "—" },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">{kpi.label}</p>
              <p className="mt-1 font-serif text-2xl font-bold text-navy-900">{kpi.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="p-4 text-sm">
            <span className="text-slate-500">Approved Reviews:</span>{" "}
            <strong className="text-navy-900">{totalReviews}</strong>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <span className="text-slate-500">Active Discussion Comments:</span>{" "}
            <strong className="text-navy-900">{totalComments}</strong>
          </CardContent>
        </Card>
      </div>

      <ArticleAnalyticsCharts dailyTraffic={dailyTraffic} categoryStats={categoryStats} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Most-Read Articles</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {mostRead.map((a) => (
              <div key={a.id} className="flex justify-between border-b border-slate-100 pb-2">
                <span className="truncate pr-4 font-medium text-navy-900">{a.title}</span>
                <span className="shrink-0 text-xs text-slate-500">{a.view_count} views</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Most-Discussed Articles</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {mostDiscussed.map((a) => (
              <div key={a.id} className="flex justify-between border-b border-slate-100 pb-2">
                <span className="truncate pr-4 font-medium text-navy-900">{a.title}</span>
                <span className="shrink-0 text-xs text-slate-500">{a.comment_count} comments</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
