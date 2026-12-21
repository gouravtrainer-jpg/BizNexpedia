import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AdminArticleReportActions,
  AdminAuthorApplicationActions,
  AdminAuthorStatusControls,
} from "@/components/admin/articles/admin-author-actions";
import { formatIstDateTime } from "@/lib/india/constants";
import type { ArticleAuthorRecord, AuthorApplicationRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminArticleAuthorsPage() {
  await requireAdminUser();

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [
    { data: applications },
    { data: authors },
    { data: subs },
    { data: mediaRows },
    { data: reports },
  ] = await Promise.all([
    db
      .from("author_applications")
      .select("*, user:user_profiles!author_applications_user_id_fkey(email, full_name)")
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("article_authors")
      .select("*, user:user_profiles!article_authors_user_id_fkey(email)")
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("article_subscriptions")
      .select("user_id, status, ends_at")
      .order("ends_at", { ascending: false }),
    db
      .from("article_media")
      .select("uploaded_by, file_size_bytes")
      .eq("is_deleted", false),
    db
      .from("article_reports")
      .select("*, article:articles(title, slug)")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const storageByUser = new Map<string, number>();
  for (const m of mediaRows ?? []) {
    const uid = String(m.uploaded_by);
    storageByUser.set(uid, (storageByUser.get(uid) ?? 0) + Number(m.file_size_bytes ?? 0));
  }

  const subByUser = new Map<string, { status: string; ends_at: string }>();
  for (const s of subs ?? []) {
    if (!subByUser.has(s.user_id)) {
      subByUser.set(s.user_id, { status: s.status, ends_at: s.ends_at });
    }
  }

  const appList = (applications ?? []) as Array<
    AuthorApplicationRecord & { user?: { email?: string; full_name?: string } }
  >;
  const authorList = (authors ?? []) as Array<
    ArticleAuthorRecord & { user?: { email?: string } }
  >;
  const reportList = reports ?? [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Author Applications, Quotas & Article Reports
        </h1>
        <p className="text-sm text-slate-600">
          Review external author applications independently from payments, monitor author media storage usage, and review reader abuse reports.
        </p>
      </div>

      {/* Author Applications Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Author Applications ({appList.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {appList.length === 0 ? (
            <p className="text-sm text-slate-500">No author applications submitted yet.</p>
          ) : (
            appList.map((app) => {
              const usr = Array.isArray(app.user) ? app.user[0] : app.user;
              return (
                <div key={app.id} className="space-y-2 rounded-lg border border-slate-200 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy-900">
                        {app.full_name}{" "}
                        <span className="font-normal text-xs text-slate-500">
                          ({usr?.email || "user"})
                        </span>
                      </p>
                      <p className="text-xs text-slate-600">
                        Expertise: {app.areas_of_expertise} · Interests: {app.writing_interests}
                      </p>
                    </div>
                    <Badge
                      variant={
                        app.status === "approved"
                          ? "success"
                          : app.status === "rejected"
                          ? "danger"
                          : app.status === "more_info_required"
                          ? "warning"
                          : "royal"
                      }
                    >
                      {app.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-700">{app.short_bio}</p>
                  {app.status !== "approved" && (
                    <AdminAuthorApplicationActions applicationId={app.id} />
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Registered & Approved Authors Directory */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Registered Article Authors ({authorList.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {authorList.length === 0 ? (
            <p className="text-sm text-slate-500">No approved external authors yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Author</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Media Plan</th>
                    <th className="pb-3 pr-4">Storage Used</th>
                    <th className="pb-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {authorList.map((a) => {
                    const usr = Array.isArray(a.user) ? a.user[0] : a.user;
                    const sub = subByUser.get(a.user_id);
                    const usedMb = ((storageByUser.get(a.user_id) ?? 0) / (1024 * 1024)).toFixed(2);
                    const isSuspended = a.status === "suspended" || !a.is_approved_author;
                    return (
                      <tr key={a.id}>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-navy-900">{a.display_name}</p>
                          <p className="text-xs text-slate-500">
                            {usr?.email} {a.slug ? `· /articles/author/${a.slug}` : ""}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={isSuspended ? "danger" : "success"}>
                            {isSuspended ? "suspended" : "approved"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {sub ? (
                            <span className="text-slate-700">
                              {sub.status} (until {formatIstDateTime(sub.ends_at)})
                            </span>
                          ) : (
                            <span className="text-slate-400">Free / Unpaid</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs font-medium text-navy-900">
                          {usedMb} MB
                        </td>
                        <td className="py-3 text-right">
                          <AdminAuthorStatusControls
                            authorId={a.id}
                            isSuspended={isSuspended}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reader Article Reports Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Reader Article Abuse Reports ({reportList.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {reportList.length === 0 ? (
            <p className="text-sm text-slate-500">No article abuse reports submitted.</p>
          ) : (
            reportList.map((r) => {
              const art = Array.isArray(r.article) ? r.article[0] : r.article;
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                  <div>
                    <p className="font-semibold text-navy-900">
                      {(art as { title?: string } | null)?.title || "Article"} ·{" "}
                      <span className="text-xs font-normal text-red-700">{r.reason}</span>
                    </p>
                    {r.details && <p className="text-xs text-slate-600">{r.details}</p>}
                    {(art as { slug?: string } | null)?.slug && (
                      <Link
                        href={`/articles/${(art as { slug: string }).slug}`}
                        className="text-xs text-royal-600 hover:underline"
                      >
                        View public article →
                      </Link>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={r.status === "open" ? "warning" : "neutral"}>{r.status}</Badge>
                    {r.status === "open" && <AdminArticleReportActions reportId={r.id} />}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
