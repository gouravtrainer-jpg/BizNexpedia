import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AdminAnalyticsCharts } from "@/components/admin/analytics-charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInrFromPaise } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [
    { count: userCount },
    { data: profiles },
    { data: categories },
    { data: payments },
    { data: subscriptions },
    { data: dailyStats },
  ] = await Promise.all([
    admin.from("user_profiles").select("id", { count: "exact", head: true }),
    admin
      .from("profiles")
      .select("id, display_name, biznex_id, category_id, editorial_status, publication_status, view_count, contact_click_count")
      .is("deleted_at", null),
    admin.from("categories").select("id, name").order("sort_order"),
    admin.from("payments").select("amount_paise, status"),
    admin.from("subscriptions").select("status"),
    admin
      .from("daily_profile_stats")
      .select("stat_date, views_count, contact_clicks_count")
      .order("stat_date", { ascending: true })
      .limit(365),
  ]);

  const profs = profiles ?? [];
  const totalViews = profs.reduce((s, p) => s + Number(p.view_count || 0), 0);
  const totalContactClicks = profs.reduce((s, p) => s + Number(p.contact_click_count || 0), 0);
  const paidRevenue = (payments ?? [])
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + Number(p.amount_paise || 0), 0);
  const activeSubs = (subscriptions ?? []).filter((s) => s.status === "active" || s.status === "expiring").length;
  const expiredSubs = (subscriptions ?? []).filter((s) => s.status === "expired").length;

  // Aggregate daily traffic
  const dailyMap = new Map<string, { views: number; clicks: number }>();
  for (const row of dailyStats ?? []) {
    const cur = dailyMap.get(row.stat_date) ?? { views: 0, clicks: 0 };
    cur.views += Number(row.views_count || 0);
    cur.clicks += Number(row.contact_clicks_count || 0);
    dailyMap.set(row.stat_date, cur);
  }
  const dailyTraffic = Array.from(dailyMap.entries()).map(([date, val]) => ({
    date,
    ...val,
  }));

  const categoryBreakdown = (categories ?? []).map((cat) => ({
    name: cat.name,
    count: profs.filter((p) => p.category_id === cat.id).length,
  }));

  const popularProfiles = [...profs]
    .sort((a, b) => Number(b.view_count || 0) - Number(a.view_count || 0))
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Platform Analytics (Private)
        </h1>
        <p className="text-sm text-slate-600">
          Traffic, editorial throughput, subscription health, and INR revenue metrics.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Contributors", value: userCount ?? 0 },
          { label: "Published / Unpublished", value: `${profs.filter((p) => p.publication_status === "published").length} / ${profs.filter((p) => p.publication_status === "unpublished").length}` },
          { label: "Active / Expired Subs", value: `${activeSubs} / ${expiredSubs}` },
          { label: "Total Revenue (INR)", value: formatInrFromPaise(paidRevenue) },
          { label: "Total Profile Views", value: totalViews },
          { label: "Contact Button Clicks", value: totalContactClicks },
          { label: "Pending Approvals", value: profs.filter((p) => p.editorial_status === "submitted").length },
          { label: "Total Profiles", value: profs.length },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-slate-500">{item.label}</p>
              <p className="mt-1 text-2xl font-bold text-navy-900">{item.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <AdminAnalyticsCharts
        dailyTraffic={dailyTraffic}
        categoryBreakdown={categoryBreakdown}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top Popular Profiles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Profile</th>
                  <th className="pb-3 pr-4">BizNex ID</th>
                  <th className="pb-3 pr-4">Views</th>
                  <th className="pb-3">Contact Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {popularProfiles.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 font-medium text-navy-900">{p.display_name}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">{p.biznex_id}</td>
                    <td className="py-2.5 pr-4 font-semibold">{p.view_count}</td>
                    <td className="py-2.5">{p.contact_click_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
