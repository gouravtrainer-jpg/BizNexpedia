import Link from "next/link";
import {
  BookOpen,
  CalendarClock,
  Eye,
  FileText,
  Pencil,
  PlusCircle,
  ShieldCheck,
} from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { getActiveArticleCategories } from "@/lib/data/articles";
import {
  ADMIN_ARTICLES_SELECT,
  computeAdminArticleStats,
  filterAndPaginateAdminArticles,
  getArticleDisplayAuthor,
  unwrapSingleRelation,
  type AdminArticleRow,
} from "@/lib/articles/admin-articles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditorialStatusBadge, PublicationStatusBadge } from "@/components/shared/status-badges";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function AdminArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{
    editorial?: string;
    publication?: string;
    q?: string;
    category?: string;
    scheduled?: string;
    submittedDate?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  await requireEditorialOrAdminUser();
  const {
    editorial,
    publication,
    q,
    category,
    scheduled,
    submittedDate,
    sort = "updated",
    page,
  } = await searchParams;

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  let list: AdminArticleRow[] = [];
  let loadError: string | null = null;
  const [articlesRes, categories] = await Promise.all([
    db
      .from("articles")
      .select(ADMIN_ARTICLES_SELECT)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(500),
    getActiveArticleCategories(),
  ]);

  if (articlesRes.error) {
    loadError = articlesRes.error.message;
  } else {
    list = (articlesRes.data as AdminArticleRow[]) ?? [];
  }

  const stats = computeAdminArticleStats(list);
  const parsedPage = page ? Number(page) : 1;
  const { paginated, totalFiltered, page: currentPage, totalPages } =
    filterAndPaginateAdminArticles(list, {
      editorial,
      publication,
      scheduled,
      category,
      submittedDate,
      q,
      sort,
      page: Number.isFinite(parsedPage) ? parsedPage : 1,
      pageSize: PAGE_SIZE,
    });

  function buildQueryUrl(overrides: Record<string, string | undefined>): string {
    const sp = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      editorial,
      publication,
      scheduled,
      category,
      submittedDate,
      q,
      sort: sort !== "updated" ? sort : undefined,
      ...overrides,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v && v.trim()) sp.set(k, v.trim());
    }
    const qs = sp.toString();
    return qs ? `/admin/articles?${qs}` : "/admin/articles";
  }

  const statCards = [
    { label: "Total Articles", value: stats.total, href: "/admin/articles" },
    { label: "Drafts", value: stats.drafts, href: "/admin/articles?editorial=draft" },
    { label: "Submitted", value: stats.submitted, href: "/admin/articles?editorial=submitted" },
    { label: "Under Review", value: stats.underReview, href: "/admin/articles?editorial=under_review" },
    {
      label: "Changes Requested",
      value: stats.changesRequested,
      href: "/admin/articles?editorial=changes_requested",
    },
    { label: "Approved", value: stats.approved, href: "/admin/articles?editorial=approved" },
    { label: "Scheduled", value: stats.scheduled, href: "/admin/articles?scheduled=1" },
    { label: "Published Live", value: stats.published, href: "/admin/articles?publication=published" },
    { label: "Rejected", value: stats.rejected, href: "/admin/articles?editorial=rejected" },
    {
      label: "Unpublished",
      value: stats.unpublished,
      href: "/admin/articles?publication=unpublished",
    },
  ];

  const tabs = [
    {
      href: "/admin/articles",
      label: `All (${stats.total})`,
      active: !editorial && !publication && scheduled !== "1",
    },
    {
      href: "/admin/articles?editorial=pending_review",
      label: `Review Queue (${stats.pendingReview})`,
      active: editorial === "pending_review",
    },
    {
      href: "/admin/articles?editorial=submitted",
      label: `Submitted (${stats.submitted})`,
      active: editorial === "submitted",
    },
    {
      href: "/admin/articles?editorial=under_review",
      label: `Under Review (${stats.underReview})`,
      active: editorial === "under_review",
    },
    {
      href: "/admin/articles?editorial=changes_requested",
      label: `Changes Requested (${stats.changesRequested})`,
      active: editorial === "changes_requested",
    },
    {
      href: "/admin/articles?editorial=approved",
      label: `Approved (${stats.approved})`,
      active: editorial === "approved",
    },
    {
      href: "/admin/articles?scheduled=1",
      label: `Scheduled (${stats.scheduled})`,
      active: scheduled === "1",
    },
    {
      href: "/admin/articles?publication=published",
      label: `Published (${stats.published})`,
      active: publication === "published",
    },
    {
      href: "/admin/articles?editorial=rejected",
      label: `Rejected (${stats.rejected})`,
      active: editorial === "rejected",
    },
    {
      href: "/admin/articles?editorial=draft",
      label: `Drafts (${stats.drafts})`,
      active: editorial === "draft",
    },
    {
      href: "/admin/articles?publication=unpublished",
      label: `Unpublished (${stats.unpublished})`,
      active: publication === "unpublished",
    },
  ];

  const hasFilters = Boolean(
    editorial || publication || scheduled || category || submittedDate || q || (sort && sort !== "updated")
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Articles &amp; Knowledge Publishing
          </h1>
          <p className="text-sm text-slate-600">
            Review contributor submissions, enforce editorial quality, schedule releases, and manage published articles.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/articles/authors">Authors &amp; Applications</Link>
          </Button>
          <Button asChild variant="royal">
            <Link href="/admin/articles/new">
              <PlusCircle className="h-4 w-4" /> Create Article
            </Link>
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          Failed to load articles: {loadError}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-5">
        {statCards.map((stat) => (
          <Link key={stat.label} href={stat.href} className="block">
            <Card className="transition hover:border-royal-300 hover:shadow-sm">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </p>
                <p className="mt-1.5 font-serif text-2xl font-bold text-navy-900">{stat.value}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  tab.active
                    ? "bg-navy-800 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>

          <form
            method="GET"
            action="/admin/articles"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            {editorial && <input type="hidden" name="editorial" value={editorial} />}
            {publication && <input type="hidden" name="publication" value={publication} />}
            {scheduled && <input type="hidden" name="scheduled" value={scheduled} />}

            <input
              type="text"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search title, slug, author name or email..."
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs lg:col-span-2"
            />

            <select
              name="category"
              defaultValue={category ?? ""}
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              name="submittedDate"
              defaultValue={submittedDate ?? ""}
              aria-label="Filter by submission or update date"
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
            />

            <div className="flex gap-2">
              <select
                name="sort"
                defaultValue={sort}
                className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="updated">Sort: Recently Updated</option>
                <option value="newest">Sort: Newest Created</option>
                <option value="oldest">Sort: Oldest First</option>
              </select>
              <button
                type="submit"
                className="h-9 rounded-md bg-navy-800 px-3.5 text-xs font-medium text-white hover:bg-navy-900"
              >
                Apply
              </button>
              {hasFilters && (
                <Link
                  href="/admin/articles"
                  className="inline-flex h-9 items-center rounded-md border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset
                </Link>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-royal-600" />
            {totalFiltered} Matching Article(s)
          </CardTitle>
          <span className="text-xs text-slate-500">
            Page {currentPage} of {totalPages}
          </span>
        </CardHeader>
        <CardContent>
          {paginated.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No articles match this filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Article</th>
                    <th className="pb-3 pr-4">Author</th>
                    <th className="pb-3 pr-4">Category</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Dates &amp; Metrics</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginated.map((a) => {
                    const cat = unwrapSingleRelation(a.category);
                    const subcat = unwrapSingleRelation(a.subcategory);
                    const author = getArticleDisplayAuthor(a);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pr-4">
                          <div className="flex items-start gap-3">
                            {a.cover_image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={a.cover_image_url}
                                alt={a.title}
                                className="h-12 w-16 shrink-0 rounded-md border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-100 text-slate-400">
                                <FileText className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`/admin/articles/${a.id}`}
                                className="font-semibold text-navy-900 hover:text-royal-700 hover:underline"
                              >
                                {a.title}
                              </Link>
                              <p className="font-mono text-xs text-slate-500">/{a.slug}</p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {a.is_featured && <Badge variant="gold">Featured</Badge>}
                                {a.is_editors_pick && (
                                  <Badge variant="royal">Editor&apos;s Pick</Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-xs">
                          <p className="font-medium text-navy-900">{author.name}</p>
                          {author.email && <p className="text-slate-500">{author.email}</p>}
                          {author.isApprovedAuthor && (
                            <span className="mt-1 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              Approved Author
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-700">
                          <p>{cat?.name || "Uncategorized"}</p>
                          {subcat?.name && (
                            <p className="text-[11px] text-slate-500">{subcat.name}</p>
                          )}
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="flex flex-col items-start gap-1">
                            <EditorialStatusBadge status={a.editorial_status} />
                            <PublicationStatusBadge status={a.publication_status} />
                            {a.is_scheduled && a.scheduled_for && a.publication_status !== "published" && (
                              <span className="inline-flex items-center gap-1 rounded bg-royal-50 px-1.5 py-0.5 text-[10px] font-medium text-royal-800">
                                <CalendarClock className="h-3 w-3" />
                                {formatIstDateTime(a.scheduled_for)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-600">
                          <p>Created: {formatIstDateTime(a.created_at)}</p>
                          <p>Updated: {formatIstDateTime(a.updated_at)}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {a.view_count} views · {Number(a.rating_average).toFixed(1)}★ ({a.rating_count})
                          </p>
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button asChild variant="royal" size="sm">
                              <Link href={`/admin/articles/${a.id}`}>
                                <ShieldCheck className="h-3.5 w-3.5" /> Review
                              </Link>
                            </Button>
                            <Button asChild variant="outline" size="sm" title="Edit Article">
                              <Link href={`/admin/articles/${a.id}/edit`}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                            <Button asChild variant="outline" size="sm" title="Full Screen Preview">
                              <Link href={`/admin/articles/${a.id}/preview`}>
                                <Eye className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <p className="text-slate-500">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(currentPage * PAGE_SIZE, totalFiltered)} of {totalFiltered}
              </p>
              <div className="flex gap-2">
                {currentPage > 1 ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildQueryUrl({ page: String(currentPage - 1) })}>Previous</Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    Previous
                  </Button>
                )}
                {currentPage < totalPages ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildQueryUrl({ page: String(currentPage + 1) })}>Next</Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    Next
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
