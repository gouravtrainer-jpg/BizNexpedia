import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/rbac";
import {
  computeEntitlementFromState,
  getAccountSubscriptionConfig,
} from "@/lib/subscriptions/account-entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIstDateTime } from "@/lib/india/constants";
import type { ArticleSubscriptionRecord, SubscriptionRecord } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

function buildUsersHref(params: {
  q?: string;
  accountType?: string;
  tier?: string;
  status?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.accountType && params.accountType !== "all") sp.set("accountType", params.accountType);
  if (params.tier && params.tier !== "all") sp.set("tier", params.tier);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/admin/users?${qs}` : "/admin/users";
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string;
    accountType?: string;
    tier?: string;
    status?: string;
    page?: string;
  }>;
}) {
  await requireAdminUser();
  const resolved = searchParams ? await searchParams : {};
  const q = (resolved.q ?? "").trim();
  const accountTypeFilter =
    resolved.accountType === "individual" || resolved.accountType === "business"
      ? resolved.accountType
      : "all";
  const tierFilter =
    resolved.tier === "free" || resolved.tier === "premium" ? resolved.tier : "all";
  const statusFilter =
    resolved.status === "active" ||
    resolved.status === "expired" ||
    resolved.status === "revoked"
      ? resolved.status
      : "all";
  const requestedPage = Math.max(1, Number.parseInt(resolved.page ?? "1", 10) || 1);

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [{ data: users }, { data: artSubs }, { data: legacySubs }, config] = await Promise.all([
    admin
      .from("user_profiles")
      .select("*, roles:user_roles!user_roles_user_id_fkey(role)")
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("article_subscriptions")
      .select("*")
      .order("ends_at", { ascending: false })
      .limit(2000),
    admin
      .from("subscriptions")
      .select("*")
      .order("ends_at", { ascending: false })
      .limit(2000),
    getAccountSubscriptionConfig(admin),
  ]);

  const artSubsByUser = new Map<string, ArticleSubscriptionRecord[]>();
  for (const row of (artSubs ?? []) as ArticleSubscriptionRecord[]) {
    const list = artSubsByUser.get(row.user_id) ?? [];
    list.push(row);
    artSubsByUser.set(row.user_id, list);
  }

  const legacySubsByUser = new Map<string, SubscriptionRecord[]>();
  for (const row of (legacySubs ?? []) as SubscriptionRecord[]) {
    const list = legacySubsByUser.get(row.user_id) ?? [];
    list.push(row);
    legacySubsByUser.set(row.user_id, list);
  }

  const enriched = (users ?? []).map((u) => {
    const roleList = ((u.roles ?? []) as Array<{ role: string }>).map((r) => r.role);
    const acctType: "individual" | "business" =
      (u as { account_type?: string }).account_type === "business" ? "business" : "individual";
    const ent = computeEntitlementFromState({
      userId: u.id,
      accountType: acctType,
      articleSubscriptions: artSubsByUser.get(u.id) ?? [],
      legacySubscriptions: legacySubsByUser.get(u.id) ?? [],
      config,
    });
    return { user: u, roleList, acctType, ent };
  });

  const qLower = q.toLowerCase();
  const filtered = enriched.filter(({ user, acctType, ent }) => {
    if (accountTypeFilter !== "all" && acctType !== accountTypeFilter) return false;
    if (tierFilter === "free" && ent.isPremiumActive) return false;
    if (tierFilter === "premium" && !ent.isPremiumActive) return false;
    if (statusFilter === "active" && !ent.isPremiumActive) return false;
    if (statusFilter === "expired" && !ent.isExpired) return false;
    if (statusFilter === "revoked" && ent.subscriptionStatus !== "cancelled") return false;
    if (qLower) {
      const hay = `${user.full_name ?? ""} ${user.email ?? ""} ${user.id}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Users &amp; Subscription Directory
          </h1>
          <p className="text-sm text-slate-600">
            Search Individual &amp; Business members, inspect subscription entitlements, and manage activations, extensions, or revocations.
          </p>
        </div>
        <Link href="/admin/subscriptions">
          <Button variant="outline" size="sm">
            Review Requests &amp; History
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="p-4">
          <form method="GET" action="/admin/users" className="grid gap-3 md:grid-cols-5">
            <Input
              name="q"
              defaultValue={q}
              placeholder="Search name, email, or user ID..."
              className="md:col-span-2"
            />
            <select
              name="accountType"
              defaultValue={accountTypeFilter}
              aria-label="Filter by account type"
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
            >
              <option value="all">All Account Types</option>
              <option value="individual">Individual</option>
              <option value="business">Business</option>
            </select>
            <select
              name="tier"
              defaultValue={tierFilter}
              aria-label="Filter by plan tier"
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
            >
              <option value="all">All Plans (Free &amp; Premium)</option>
              <option value="free">Free</option>
              <option value="premium">Active Premium</option>
            </select>
            <div className="flex gap-2">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by subscription status"
                className="h-10 flex-1 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="revoked">Revoked</option>
              </select>
              <Button type="submit" size="sm" className="h-10 shrink-0">
                Filter
              </Button>
              {(q ||
                accountTypeFilter !== "all" ||
                tierFilter !== "all" ||
                statusFilter !== "all") && (
                <Link
                  href="/admin/users"
                  className="inline-flex h-10 shrink-0 items-center rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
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
          <CardTitle className="text-base">
            {totalFiltered} Matching User(s)
            {totalFiltered !== enriched.length ? ` of ${enriched.length} total` : ""}
          </CardTitle>
          <span className="text-xs text-slate-500">
            Page {currentPage} of {totalPages}
          </span>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Member</th>
                  <th className="pb-3 pr-4">Account Type</th>
                  <th className="pb-3 pr-4">Plan &amp; Status</th>
                  <th className="pb-3 pr-4">Expiry (IST)</th>
                  <th className="pb-3 pr-4">Roles</th>
                  <th className="pb-3 pr-4">Joined (IST)</th>
                  <th className="pb-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                      No users match the selected search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  pageItems.map(({ user: u, roleList, acctType, ent }) => {
                    const statusBadge = ent.isPremiumActive ? (
                      <Badge variant="royal">
                        {ent.subscriptionStatus === "expiring" ? "Expiring Soon" : ent.planLabel}
                      </Badge>
                    ) : ent.subscriptionStatus === "cancelled" ? (
                      <Badge variant="danger">Revoked</Badge>
                    ) : ent.isExpired ? (
                      <Badge variant="warning">Expired Premium</Badge>
                    ) : (
                      <Badge variant="neutral">{ent.planLabel}</Badge>
                    );

                    return (
                      <tr key={u.id}>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            <MemberAvatar
                              src={(u as { avatar_url?: string | null }).avatar_url ?? null}
                              name={u.full_name}
                              email={u.email}
                              accountType={acctType}
                              isPremiumActive={ent.isPremiumActive}
                              size="sm"
                            />
                            <div>
                              <Link
                                href={`/admin/users/${u.id}`}
                                className="font-medium text-navy-900 hover:text-royal-700 hover:underline"
                              >
                                {u.full_name || "—"}
                              </Link>
                              <p className="text-xs text-slate-500">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant="outline" className="capitalize">
                            {acctType}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-col items-start gap-1">
                            {statusBadge}
                            {ent.grantSource && (
                              <span className="text-[11px] text-slate-500">
                                via {ent.grantSource === "manual_admin" ? "Admin / Offline" : "Razorpay"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {ent.expiresAt ? formatIstDateTime(ent.expiresAt) : "—"}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap gap-1">
                            {roleList.map((r) => (
                              <Badge key={r} variant={r === "contributor" ? "neutral" : "royal"}>
                                {r}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(u.created_at)}
                        </td>
                        <td className="py-3 text-right">
                          <Link href={`/admin/users/${u.id}`}>
                            <Button variant="outline" size="sm">
                              Manage &rarr;
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <span className="text-slate-500">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(currentPage * PAGE_SIZE, totalFiltered)} of {totalFiltered}
              </span>
              <div className="flex gap-2">
                {currentPage > 1 && (
                  <Link
                    href={buildUsersHref({
                      q,
                      accountType: accountTypeFilter,
                      tier: tierFilter,
                      status: statusFilter,
                      page: currentPage - 1,
                    })}
                  >
                    <Button variant="outline" size="sm">
                      Previous
                    </Button>
                  </Link>
                )}
                {currentPage < totalPages && (
                  <Link
                    href={buildUsersHref({
                      q,
                      accountType: accountTypeFilter,
                      tier: tierFilter,
                      status: statusFilter,
                      page: currentPage + 1,
                    })}
                  >
                    <Button variant="outline" size="sm">
                      Next
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
