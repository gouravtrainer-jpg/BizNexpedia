import Link from "next/link";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileEditRequestActions } from "@/components/admin/profile-edit-request-actions";
import {
  EditorialStatusBadge,
  PaymentStatusBadge,
  PublicationStatusBadge,
  VerificationStatusBadge,
} from "@/components/shared/status-badges";
import { formatIstDateTime } from "@/lib/india/constants";
import type { ProfileEditRequestRecord } from "@/types/database";

export const dynamic = "force-dynamic";

interface EditRequestAdminRow extends ProfileEditRequestRecord {
  profile?: {
    id: string;
    biznex_id: string;
    slug: string;
    display_name: string;
    editorial_status: "draft" | "submitted" | "under_review" | "changes_requested" | "approved" | "rejected";
    publication_status: "unpublished" | "published" | "suspended" | "archived";
    updated_at: string;
    category?: { singular_name?: string; slug?: string } | Array<{ singular_name?: string; slug?: string }> | null;
  } | Array<{
    id: string;
    biznex_id: string;
    slug: string;
    display_name: string;
    editorial_status: "draft" | "submitted" | "under_review" | "changes_requested" | "approved" | "rejected";
    publication_status: "unpublished" | "published" | "suspended" | "archived";
    updated_at: string;
    category?: { singular_name?: string; slug?: string } | Array<{ singular_name?: string; slug?: string }> | null;
  }> | null;
  contributor?: {
    id: string;
    full_name?: string | null;
    email?: string | null;
  } | Array<{
    id: string;
    full_name?: string | null;
    email?: string | null;
  }> | null;
}

function unwrap<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

function editReqBadge(status: ProfileEditRequestRecord["status"]) {
  const map: Record<
    ProfileEditRequestRecord["status"],
    { label: string; variant: "neutral" | "royal" | "warning" | "success" | "danger" }
  > = {
    pending: { label: "Edit Request Pending", variant: "warning" },
    approved: { label: "Approved – Editing Unlocked", variant: "success" },
    rejected: { label: "Request Rejected", variant: "danger" },
    submitted: { label: "Updates Submitted", variant: "royal" },
    under_review: { label: "Reapproval Under Review", variant: "warning" },
    changes_requested: { label: "Additional Changes Requested", variant: "warning" },
    reapproved: { label: "Reapproved & Live", variant: "success" },
    reapproval_rejected: { label: "Update Rejected", variant: "danger" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export default async function AdminProfilesListPage({
  searchParams,
}: {
  searchParams: Promise<{
    editorial?: string;
    publication?: string;
    category?: string;
    q?: string;
    tab?: string;
    reqStatus?: string;
  }>;
}) {
  const ctx = await requireEditorialOrAdminUser();
  const { editorial, publication, category, q, tab, reqStatus } = await searchParams;

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  let profileQuery = admin
    .from("profiles")
    .select(
      "id, biznex_id, slug, display_name, city, editorial_status, publication_status, payment_status, verification_status, updated_at, category:categories(singular_name, slug), owner:user_profiles!profiles_owner_user_id_fkey(email, full_name)"
    )
    .order("updated_at", { ascending: false })
    .limit(250);

  if (publication !== "archived") {
    profileQuery = profileQuery.is("deleted_at", null);
  }
  if (editorial) {
    profileQuery = profileQuery.eq("editorial_status", editorial);
  }
  if (publication) {
    profileQuery = profileQuery.eq("publication_status", publication);
  }

  const [{ data: rawProfiles }, { data: rawEditRequests }] = await Promise.all([
    profileQuery,
    admin
      .from("profile_edit_requests")
      .select(
        "*, profile:profiles!profile_edit_requests_profile_id_fkey(id, biznex_id, slug, display_name, editorial_status, publication_status, updated_at, category:categories(singular_name, slug)), contributor:user_profiles!profile_edit_requests_contributor_id_fkey(id, full_name, email)"
      )
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const allEditRequests = (rawEditRequests as EditRequestAdminRow[] | null) ?? [];

  const stats = {
    pendingEditRequests: allEditRequests.filter((r) => r.status === "pending").length,
    approvedEditRequests: allEditRequests.filter((r) => r.status === "approved").length,
    rejectedEditRequests: allEditRequests.filter(
      (r) => r.status === "rejected" || r.status === "reapproval_rejected"
    ).length,
    awaitingReapproval: allEditRequests.filter(
      (r) => r.status === "submitted" || r.status === "under_review"
    ).length,
  };

  const term = (q ?? "").trim().toLowerCase();
  const categoryFilter = (category ?? "").trim().toLowerCase();

  const filteredProfiles = (rawProfiles ?? []).filter((p) => {
    const pCat = unwrap(
      p.category as { singular_name?: string; slug?: string } | Array<{ singular_name?: string; slug?: string }> | null
    );
    if (categoryFilter && categoryFilter !== "all" && pCat?.slug !== categoryFilter) {
      return false;
    }
    if (!term) return true;
    const owner = unwrap(
      p.owner as { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null
    );
    return [
      p.display_name,
      p.biznex_id,
      (p as { city?: string }).city ?? "",
      owner?.full_name ?? "",
      owner?.email ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const filteredEditRequests = allEditRequests.filter((r) => {
    if (reqStatus === "awaiting_reapproval") {
      if (r.status !== "submitted" && r.status !== "under_review") return false;
    } else if (reqStatus === "rejected") {
      if (r.status !== "rejected" && r.status !== "reapproval_rejected") return false;
    } else if (reqStatus && r.status !== reqStatus) {
      return false;
    }

    if (!term) return true;
    const prof = unwrap(r.profile);
    const contrib = unwrap(r.contributor);
    return [
      prof?.display_name ?? "",
      prof?.biznex_id ?? "",
      contrib?.full_name ?? "",
      contrib?.email ?? "",
      r.request_reason,
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const showingEditRequests = tab === "edit_requests";

  const activeRequestByProfileId = new Map<string, ProfileEditRequestRecord>();
  for (const r of allEditRequests) {
    if (
      ["pending", "approved", "submitted", "under_review", "changes_requested"].includes(r.status) &&
      !activeRequestByProfileId.has(r.profile_id)
    ) {
      activeRequestByProfileId.set(r.profile_id, r);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Profiles Queue &amp; Edit Authorization
          </h1>
          <p className="text-sm text-slate-600">
            {showingEditRequests
              ? "Authorize post-approval profile edit requests and review staged updates without disrupting live public profiles."
              : editorial
              ? `Filtered by editorial status: ${editorial.replace("_", " ")}`
              : publication
              ? `Filtered by publication status: ${publication}`
              : "All active profiles across every category"}
          </p>
        </div>

        <form className="flex flex-wrap gap-2" action="/admin/profiles" method="GET">
          {showingEditRequests && <input type="hidden" name="tab" value="edit_requests" />}
          {reqStatus && <input type="hidden" name="reqStatus" value={reqStatus} />}
          {editorial && <input type="hidden" name="editorial" value={editorial} />}
          {publication && <input type="hidden" name="publication" value={publication} />}
          {categoryFilter && <input type="hidden" name="category" value={categoryFilter} />}
          <input
            type="text"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search profile name, BizNex ID, contributor name or email..."
            className="h-9 w-72 rounded-md border border-slate-300 bg-white px-3 text-sm"
          />
          <button
            type="submit"
            className="h-9 rounded-md bg-navy-800 px-3.5 text-xs font-medium text-white hover:bg-navy-900"
          >
            Search
          </button>
        </form>
      </div>

      {/* Edit Request & Reapproval KPI Counters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Pending Edit Requests",
            value: stats.pendingEditRequests,
            href: "/admin/profiles?tab=edit_requests&reqStatus=pending",
          },
          {
            label: "Approved Edit Requests",
            value: stats.approvedEditRequests,
            href: "/admin/profiles?tab=edit_requests&reqStatus=approved",
          },
          {
            label: "Rejected Edit Requests",
            value: stats.rejectedEditRequests,
            href: "/admin/profiles?tab=edit_requests&reqStatus=rejected",
          },
          {
            label: "Profiles Awaiting Reapproval",
            value: stats.awaitingReapproval,
            href: "/admin/profiles?tab=edit_requests&reqStatus=awaiting_reapproval",
          },
        ].map((card) => (
          <Link key={card.label} href={card.href} className="block">
            <Card className="transition hover:border-royal-300 hover:shadow-sm">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </p>
                <p className="mt-1.5 font-serif text-2xl font-bold text-navy-900">{card.value}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Queue Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            href: "/admin/profiles",
            label: "All Profiles",
            active: !showingEditRequests && !editorial && !publication,
          },
          {
            href: "/admin/profiles?editorial=submitted",
            label: "Submitted",
            active: !showingEditRequests && editorial === "submitted",
          },
          {
            href: "/admin/profiles?editorial=under_review",
            label: "Under Review",
            active: !showingEditRequests && editorial === "under_review",
          },
          {
            href: "/admin/profiles?editorial=changes_requested",
            label: "Changes Requested",
            active: !showingEditRequests && editorial === "changes_requested",
          },
          {
            href: "/admin/profiles?editorial=approved",
            label: "Approved Profiles",
            active: !showingEditRequests && editorial === "approved",
          },
          {
            href: "/admin/profiles?publication=published",
            label: "Published Profiles",
            active: !showingEditRequests && publication === "published",
          },
          {
            href: "/admin/profiles?tab=edit_requests",
            label: `Profile Edit Requests (${stats.pendingEditRequests + stats.awaitingReapproval})`,
            active: showingEditRequests,
          },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              t.active
                ? "bg-navy-800 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {/* Category Filter Pills */}
      {!showingEditRequests && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Category:
          </span>
          {[
            { slug: "", label: "All" },
            { slug: "individual", label: "IND" },
            { slug: "business", label: "BIZ" },
            { slug: "brand", label: "BRD" },
            { slug: "organisation", label: "ORG" },
            { slug: "institution", label: "INS" },
            { slug: "doctor", label: "DOC" },
            { slug: "iac", label: "IAC" },
            { slug: "wka", label: "WKA" },
          ].map((c) => {
            const active = (categoryFilter || "") === c.slug;
            const qs = new URLSearchParams();
            if (editorial) qs.set("editorial", editorial);
            if (publication) qs.set("publication", publication);
            if (q) qs.set("q", q);
            if (c.slug) qs.set("category", c.slug);
            const href = qs.toString() ? `/admin/profiles?${qs.toString()}` : "/admin/profiles";
            return (
              <Link
                key={c.label}
                href={href}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? "bg-royal-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {c.label}
              </Link>
            );
          })}
        </div>
      )}

      {showingEditRequests ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Profile Edit Requests ({filteredEditRequests.length})
                </CardTitle>
                <CardDescription>
                  Review contributor edit requests, grant editing access, or inspect staged profile changes before reapproval.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { href: "/admin/profiles?tab=edit_requests", label: "All", active: !reqStatus },
                  {
                    href: "/admin/profiles?tab=edit_requests&reqStatus=pending",
                    label: "Pending",
                    active: reqStatus === "pending",
                  },
                  {
                    href: "/admin/profiles?tab=edit_requests&reqStatus=approved",
                    label: "Unlocked",
                    active: reqStatus === "approved",
                  },
                  {
                    href: "/admin/profiles?tab=edit_requests&reqStatus=awaiting_reapproval",
                    label: "Awaiting Reapproval",
                    active: reqStatus === "awaiting_reapproval",
                  },
                  {
                    href: "/admin/profiles?tab=edit_requests&reqStatus=reapproved",
                    label: "Reapproved",
                    active: reqStatus === "reapproved",
                  },
                  {
                    href: "/admin/profiles?tab=edit_requests&reqStatus=rejected",
                    label: "Rejected",
                    active: reqStatus === "rejected",
                  },
                ].map((sub) => (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    className={`rounded-md px-2.5 py-1 ${
                      sub.active
                        ? "bg-royal-600 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {sub.label}
                  </Link>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredEditRequests.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No profile edit requests match this filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="pb-3 pr-4">Profile / BizNex ID</th>
                      <th className="pb-3 pr-4">Contributor</th>
                      <th className="pb-3 pr-4">Request Reason &amp; Changes</th>
                      <th className="pb-3 pr-4">Dates</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEditRequests.map((req) => {
                      const prof = unwrap(req.profile);
                      const contrib = unwrap(req.contributor);
                      const cat = unwrap(prof?.category);
                      return (
                        <tr key={req.id}>
                          <td className="py-3.5 pr-4 align-top">
                            <Link
                              href={`/admin/profiles/${req.profile_id}`}
                              className="font-semibold text-navy-900 hover:text-royal-700 hover:underline"
                            >
                              {prof?.display_name || "Profile"}
                            </Link>
                            <p className="font-mono text-xs text-slate-500">
                              {prof?.biznex_id} · {cat?.singular_name || ""}
                            </p>
                            {prof && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                <EditorialStatusBadge status={prof.editorial_status} />
                                <PublicationStatusBadge status={prof.publication_status} />
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 align-top text-xs">
                            <p className="font-medium text-navy-900">
                              {contrib?.full_name || "Contributor"}
                            </p>
                            <p className="text-slate-500">{contrib?.email || req.contributor_id}</p>
                          </td>
                          <td className="max-w-xs py-3.5 pr-4 align-top text-xs text-slate-700">
                            <p className="font-medium text-navy-900">{req.request_reason}</p>
                            {req.requested_changes && (
                              <p className="mt-1 text-slate-600">{req.requested_changes}</p>
                            )}
                            {req.rejection_reason && (
                              <p className="mt-1 text-amber-800">
                                Feedback: {req.rejection_reason}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 align-top text-xs text-slate-500">
                            <p>Requested: {formatIstDateTime(req.created_at)}</p>
                            {req.previous_approval_at && (
                              <p>Prev Approved: {formatIstDateTime(req.previous_approval_at)}</p>
                            )}
                            {req.submitted_at && (
                              <p>Submitted: {formatIstDateTime(req.submitted_at)}</p>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 align-top">{editReqBadge(req.status)}</td>
                          <td className="py-3.5 text-right align-top">
                            <div className="flex flex-col items-end gap-2">
                              <Button asChild variant="outline" size="sm">
                                <Link href={`/admin/profiles/${req.profile_id}`}>
                                  Inspect &amp; Diff
                                </Link>
                              </Button>
                              {(req.status === "pending" ||
                                req.status === "submitted" ||
                                req.status === "under_review") && (
                                <ProfileEditRequestActions
                                  requestId={req.id}
                                  status={req.status}
                                  isAdmin={ctx.isAdmin}
                                  compact
                                />
                              )}
                            </div>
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
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{filteredProfiles.length} Profile(s)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Profile / BizNex ID</th>
                    <th className="pb-3 pr-4">Contributor</th>
                    <th className="pb-3 pr-4">Editorial</th>
                    <th className="pb-3 pr-4">Publication</th>
                    <th className="pb-3 pr-4">Payment</th>
                    <th className="pb-3 pr-4">Verification</th>
                    <th className="pb-3 pr-4">Updated</th>
                    <th className="pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProfiles.map((p) => {
                    const cat = Array.isArray(p.category) ? p.category[0] : p.category;
                    const owner = Array.isArray(p.owner) ? p.owner[0] : p.owner;
                    const activeEdit = activeRequestByProfileId.get(p.id);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-navy-900">{p.display_name}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {p.biznex_id} · {(cat as { singular_name?: string } | null)?.singular_name}
                          </p>
                          {activeEdit && <div className="mt-1">{editReqBadge(activeEdit.status)}</div>}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          <p>{(owner as { full_name?: string } | null)?.full_name || "Contributor"}</p>
                          <p className="text-slate-400">{(owner as { email?: string } | null)?.email}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <EditorialStatusBadge status={p.editorial_status} />
                        </td>
                        <td className="py-3 pr-4">
                          <PublicationStatusBadge status={p.publication_status} />
                        </td>
                        <td className="py-3 pr-4">
                          <PaymentStatusBadge status={p.payment_status} />
                        </td>
                        <td className="py-3 pr-4">
                          <VerificationStatusBadge status={p.verification_status} />
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(p.updated_at)}
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            href={`/admin/profiles/${p.id}`}
                            className="rounded-md bg-royal-50 px-2.5 py-1 text-xs font-semibold text-royal-700 hover:bg-royal-100"
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
