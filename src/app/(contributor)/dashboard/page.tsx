import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  FileEdit,
  Globe,
  Lock,
  PlusCircle,
} from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { listUserSubscriptionRequests } from "@/lib/subscriptions/manual-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EditorialStatusBadge,
  PaymentStatusBadge,
  PublicationStatusBadge,
  SubscriptionStatusBadge,
} from "@/components/shared/status-badges";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type { NotificationRecord, ProfileWithCategory } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorDashboardPage() {
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const [
    { data: profilesData },
    { data: notificationsData },
    entitlement,
    manualRequests,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, biznex_id, display_name, editorial_status, publication_status, payment_status, subscription_status, updated_at, category:categories(name, singular_name, slug)"
      )
      .eq("owner_user_id", ctx.userId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("notifications")
      .select("id, title, message, action_url, is_read, created_at")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(5),
    getUserAccountEntitlement(ctx.userId, {
      client: supabase,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
    }),
    (async () => {
      try {
        return await listUserSubscriptionRequests(ctx.userId, createAdminClient());
      } catch {
        return [];
      }
    })(),
  ]);

  const latestManualReq = manualRequests[0] ?? null;

  const profiles = ((profilesData ?? []) as unknown as ProfileWithCategory[]).map((p) => ({
    ...p,
    category: Array.isArray(p.category) ? p.category[0] : p.category,
  }));
  const notifications = (notificationsData as NotificationRecord[]) ?? [];

  const counts = {
    total: profiles.length,
    draft: profiles.filter((p) => p.editorial_status === "draft").length,
    submitted: profiles.filter((p) => p.editorial_status === "submitted").length,
    underReview: profiles.filter((p) => p.editorial_status === "under_review").length,
    changesRequested: profiles.filter((p) => p.editorial_status === "changes_requested").length,
    approved: profiles.filter((p) => p.editorial_status === "approved").length,
    published: profiles.filter((p) => p.publication_status === "published").length,
  };

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Welcome back, {ctx.profile?.full_name || ctx.email}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your BizNexpedia profiles, track editorial reviews, handle corrections, and monitor renewals.
          </p>
        </div>
        <Button asChild variant="royal">
          <Link href="/dashboard/profiles/new">
            <PlusCircle className="h-4 w-4" />
            Create New Profile
          </Link>
        </Button>
      </div>

      {/* Correction Callout */}
      {counts.changesRequested > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h2 className="font-semibold text-amber-950">
                  {counts.changesRequested} profile(s) require corrections
                </h2>
                <p className="text-sm text-amber-800">
                  Review editor correction notes, update the requested information, and resubmit.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="border-amber-400 bg-white">
              <Link href="/dashboard/profiles?filter=changes_requested">View Affected Profiles</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Status Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Total Profiles", value: counts.total, icon: FileEdit },
          { label: "Drafts", value: counts.draft, icon: FileEdit },
          { label: "Submitted", value: counts.submitted, icon: Clock },
          { label: "Under Review", value: counts.underReview, icon: Clock },
          { label: "Needs Changes", value: counts.changesRequested, icon: AlertTriangle },
          { label: "Approved", value: counts.approved, icon: CheckCircle2 },
          { label: "Published", value: counts.published, icon: Globe },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-slate-500">{stat.label}</p>
              <p className="mt-2 text-2xl font-bold text-navy-900">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Billing & Notifications Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4 text-royal-600" />
              Account Plan: {entitlement.planLabel}
            </CardTitle>
            <Link href="/dashboard/billing" className="text-xs font-semibold text-royal-600 hover:underline">
              Manage Plan &amp; Billing
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <div>
                <p className="text-xs text-slate-500">Account Type &amp; Status</p>
                <p className="font-semibold capitalize text-navy-900">
                  {entitlement.accountType} · {entitlement.isPremiumActive ? "Premium Active" : entitlement.isExpired ? "Premium Expired (Free)" : "Free Tier"}
                </p>
                {entitlement.expiresAt && (
                  <p className="text-xs text-slate-500">
                    Valid until {formatIstDateTime(entitlement.expiresAt)}
                  </p>
                )}
              </div>
              <Badge variant={entitlement.isPremiumActive ? "success" : "neutral"}>
                {entitlement.planTier.toUpperCase()}
              </Badge>
            </div>

            <ul className="space-y-1.5 text-xs">
              {entitlement.featureList.map((feat) => (
                <li key={feat.label} className="flex items-center gap-2">
                  {feat.enabled ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className={feat.enabled ? "text-slate-700" : "text-slate-400"}>
                    {feat.label}
                  </span>
                </li>
              ))}
            </ul>

            {latestManualReq && (
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                <span className="text-slate-600">Latest manual request</span>
                <Badge
                  variant={
                    latestManualReq.status === "approved"
                      ? "success"
                      : latestManualReq.status === "rejected"
                      ? "danger"
                      : "warning"
                  }
                >
                  {latestManualReq.status}
                </Badge>
              </div>
            )}

            {!entitlement.isPremiumActive && (
              <Button asChild size="sm" variant="royal" className="w-full">
                <Link href="/dashboard/billing">
                  Upgrade to {entitlement.accountType === "business" ? "Business" : "Individual"} Premium (
                  {formatInrFromPaise(entitlement.upgradePricePaise)}/yr)
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-royal-600" />
              Recent Notifications
            </CardTitle>
            <Link
              href="/dashboard/notifications"
              className="text-xs font-semibold text-royal-600 hover:underline"
            >
              View All
            </Link>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500">No notifications yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {notifications.map((n) => (
                  <li key={n.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-navy-900">{n.title}</span>
                      <span className="text-[11px] text-slate-400">
                        {formatIstDateTime(n.created_at, true)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Profiles */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Your Profiles</CardTitle>
          <Link href="/dashboard/profiles" className="text-xs font-semibold text-royal-600 hover:underline">
            Manage All
          </Link>
        </CardHeader>
        <CardContent>
          {profiles.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">You have not created any profiles yet.</p>
              <Button asChild variant="royal" size="sm" className="mt-4">
                <Link href="/dashboard/profiles/new">Create Your First Profile</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Name & ID</th>
                    <th className="pb-3 pr-4">Category</th>
                    <th className="pb-3 pr-4">Editorial</th>
                    <th className="pb-3 pr-4">Publication</th>
                    <th className="pb-3 pr-4">Payment</th>
                    <th className="pb-3 pr-4">Subscription</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {profiles.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">{p.display_name}</p>
                        <p className="font-mono text-xs text-slate-500">{p.biznex_id}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {p.category?.singular_name}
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
                        <SubscriptionStatusBadge status={p.subscription_status} />
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex gap-2">
                          <Link
                            href={`/dashboard/profiles/${p.id}/edit`}
                            className="text-xs font-semibold text-royal-600 hover:underline"
                          >
                            {["draft", "changes_requested"].includes(p.editorial_status)
                              ? "Edit"
                              : "View"}
                          </Link>
                          <Link
                            href={`/dashboard/profiles/${p.id}/preview`}
                            className="text-xs font-medium text-slate-600 hover:underline"
                          >
                            Preview
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
