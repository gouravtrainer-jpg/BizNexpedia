import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Eye,
  FileWarning,
  Globe,
  Layers,
  UserCheck,
  Users,
} from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import {
  computeEntitlementFromState,
  getAccountSubscriptionConfig,
} from "@/lib/subscriptions/account-entitlements";
import { listAllSubscriptionRequestsForAdmin } from "@/lib/subscriptions/manual-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import {
  EditorialStatusBadge,
  PublicationStatusBadge,
} from "@/components/shared/status-badges";
import type { ArticleSubscriptionRecord, SubscriptionRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const ctx = await requireEditorialOrAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [
    { data: profiles },
    usersRes,
    paymentsRes,
    articlePaymentsRes,
    artSubsRes,
    legacySubsRes,
    verifyRes,
    subRequests,
    config,
    { data: recentProfiles },
    editReqCountRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("id, editorial_status, publication_status, view_count, contact_click_count")
      .is("deleted_at", null),
    ctx.isAdmin
      ? admin.from("user_profiles").select("id, account_type")
      : Promise.resolve({ data: null }),
    ctx.isAdmin
      ? admin.from("payments").select("amount_paise, status")
      : Promise.resolve({ data: null }),
    ctx.isAdmin
      ? admin.from("article_payments").select("amount_paise, status")
      : Promise.resolve({ data: null }),
    ctx.isAdmin
      ? admin.from("article_subscriptions").select("*").order("ends_at", { ascending: false })
      : Promise.resolve({ data: null }),
    ctx.isAdmin
      ? admin.from("subscriptions").select("*").order("ends_at", { ascending: false })
      : Promise.resolve({ data: null }),
    ctx.isAdmin
      ? admin
          .from("verification_requests")
          .select("id", { count: "exact", head: true })
          .in("status", ["pending", "more_info_required"])
      : Promise.resolve({ count: null }),
    ctx.isAdmin
      ? listAllSubscriptionRequestsForAdmin(admin).catch(() => [])
      : Promise.resolve([]),
    getAccountSubscriptionConfig(admin),
    admin
      .from("profiles")
      .select("id, biznex_id, display_name, editorial_status, publication_status, updated_at, category:categories(singular_name)")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(8),
    ctx.isAdmin
      ? admin
          .from("profile_edit_requests")
          .select("id", { count: "exact", head: true })
          .in("status", ["pending", "submitted", "under_review"])
      : Promise.resolve({ count: null }),
  ]);

  const userList = (usersRes.data ?? []) as Array<{ id: string; account_type?: string }>;
  const pendingVerifyCount = verifyRes.count;

  const allProfiles = profiles ?? [];
  const pendingApproval = allProfiles.filter((p) => p.editorial_status === "submitted").length;
  const underReview = allProfiles.filter((p) => p.editorial_status === "under_review").length;
  const changesReq = allProfiles.filter((p) => p.editorial_status === "changes_requested").length;
  const approved = allProfiles.filter((p) => p.editorial_status === "approved").length;
  const published = allProfiles.filter((p) => p.publication_status === "published").length;
  const totalViews = allProfiles.reduce((acc, p) => acc + Number(p.view_count || 0), 0);

  // Authoritative Subscription & Payment metrics
  const artSubsByUser = new Map<string, ArticleSubscriptionRecord[]>();
  for (const s of (artSubsRes.data ?? []) as ArticleSubscriptionRecord[]) {
    const arr = artSubsByUser.get(s.user_id) ?? [];
    arr.push(s);
    artSubsByUser.set(s.user_id, arr);
  }
  const legSubsByUser = new Map<string, SubscriptionRecord[]>();
  for (const s of (legacySubsRes.data ?? []) as SubscriptionRecord[]) {
    const arr = legSubsByUser.get(s.user_id) ?? [];
    arr.push(s);
    legSubsByUser.set(s.user_id, arr);
  }

  let individualAccounts = 0;
  let businessAccounts = 0;
  let freeAccounts = 0;
  let activePremiumIndividual = 0;
  let activePremiumBusiness = 0;
  let expiredSubscriptions = 0;

  for (const u of userList) {
    const acctType = u.account_type === "business" ? "business" : "individual";
    if (acctType === "business") businessAccounts += 1;
    else individualAccounts += 1;

    const ent = computeEntitlementFromState({
      userId: u.id,
      accountType: acctType,
      articleSubscriptions: artSubsByUser.get(u.id) ?? [],
      legacySubscriptions: legSubsByUser.get(u.id) ?? [],
      config,
    });

    if (ent.isPremiumActive) {
      if (acctType === "business") activePremiumBusiness += 1;
      else activePremiumIndividual += 1;
    } else {
      freeAccounts += 1;
      if (ent.isExpired) expiredSubscriptions += 1;
    }
  }

  const pendingSubRequests = subRequests.filter(
    (r) => r.status === "pending" || r.status === "under_review"
  ).length;

  const verifiedTransactions = [...(paymentsRes.data ?? []), ...(articlePaymentsRes.data ?? [])].filter(
    (p) => p.status === "paid"
  );
  const totalRevenuePaise = verifiedTransactions.reduce(
    (acc, p) => acc + Number(p.amount_paise || 0),
    0
  );

  const summaryCards = [
    { label: "Total Profiles", value: allProfiles.length, icon: Layers, href: "/admin/profiles" },
    { label: "Pending Approvals", value: pendingApproval, icon: Clock, href: "/admin/profiles?editorial=submitted" },
    { label: "Under Review", value: underReview, icon: FileWarning, href: "/admin/profiles?editorial=under_review" },
    { label: "Changes Requested", value: changesReq, icon: FileWarning, href: "/admin/profiles?editorial=changes_requested" },
    { label: "Approved (Ready)", value: approved, icon: CheckCircle2, href: "/admin/profiles?editorial=approved" },
    { label: "Published Live", value: published, icon: Globe, href: "/admin/profiles?publication=published" },
    ...(ctx.isAdmin
      ? [
          { label: "Profile Edit Requests", value: editReqCountRes.count ?? 0, icon: FileWarning, href: "/admin/profiles?tab=edit_requests" },
          { label: "Pending Verifications", value: pendingVerifyCount ?? 0, icon: BadgeCheck, href: "/admin/verification" },
          { label: "Registered Users", value: userList.length, icon: Users, href: "/admin/users" },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Admin Governance Dashboard
        </h1>
        <p className="text-sm text-slate-600">
          Real-time database overview of users, subscriptions, requests, editorial queues{ctx.isAdmin ? ", verification, and verified revenue" : ""}.
        </p>
      </div>

      {ctx.isAdmin && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Accounts, Subscriptions &amp; Verified Payments
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Link href="/admin/users">
              <Card className="transition hover:border-royal-300 hover:shadow-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Individual / Business</span>
                    <UserCheck className="h-4 w-4 text-royal-600" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-navy-900">
                    {individualAccounts} <span className="text-sm font-normal text-slate-400">/</span>{" "}
                    {businessAccounts}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{freeAccounts} currently Free</p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/admin/users?accountType=individual&tier=premium">
              <Card className="transition hover:border-royal-300 hover:shadow-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Premium Individual</span>
                    <Crown className="h-4 w-4 text-royal-600" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-navy-900">{activePremiumIndividual}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Active subscriptions</p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/admin/users?accountType=business&tier=premium">
              <Card className="transition hover:border-royal-300 hover:shadow-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Premium Business</span>
                    <Building2 className="h-4 w-4 text-gold-600" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-navy-900">{activePremiumBusiness}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Active subscriptions</p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/admin/subscriptions">
              <Card className="transition hover:border-royal-300 hover:shadow-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Pending Requests</span>
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-navy-900">{pendingSubRequests}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{expiredSubscriptions} expired</p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/admin/payments">
              <Card className="transition hover:border-royal-300 hover:shadow-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Verified Payments ({verifiedTransactions.length})</span>
                    <CreditCard className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-navy-900">
                    {formatInrFromPaise(totalRevenuePaise)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Razorpay settled INR</p>
                </CardContent>
              </Card>
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map((card) => (
          <Link key={card.label} href={card.href}>
            <Card className="transition hover:border-royal-300 hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className="mt-1 text-2xl font-bold text-navy-900">{card.value}</p>
                </div>
                <card.icon className="h-6 w-6 text-royal-600" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardContent className="flex items-center justify-between p-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Cumulative Profile Views</p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{totalViews}</p>
          </div>
          <Eye className="h-6 w-6 text-royal-600" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Recent Profile Activity</CardTitle>
          <Link href="/admin/profiles" className="text-xs font-semibold text-royal-600 hover:underline">
            View All Profiles
          </Link>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Profile</th>
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4">Editorial</th>
                  <th className="pb-3 pr-4">Publication</th>
                  <th className="pb-3 pr-4">Updated (IST)</th>
                  <th className="pb-3 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(recentProfiles ?? []).map((p) => {
                  const cat = Array.isArray(p.category) ? p.category[0] : p.category;
                  return (
                    <tr key={p.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">{p.display_name}</p>
                        <p className="font-mono text-xs text-slate-500">{p.biznex_id}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {(cat as { singular_name?: string } | null)?.singular_name}
                      </td>
                      <td className="py-3 pr-4">
                        <EditorialStatusBadge status={p.editorial_status} />
                      </td>
                      <td className="py-3 pr-4">
                        <PublicationStatusBadge status={p.publication_status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500">
                        {formatIstDateTime(p.updated_at, true)}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/admin/profiles/${p.id}`}
                          className="text-xs font-semibold text-royal-600 hover:underline"
                        >
                          Inspect →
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
    </div>
  );
}
