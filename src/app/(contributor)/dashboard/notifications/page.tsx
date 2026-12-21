import Link from "next/link";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatIstDateTime } from "@/lib/india/constants";
import type { NotificationRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorNotificationsPage() {
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(50);

  const notifications = (data as NotificationRecord[]) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">Notifications</h1>
        <p className="text-sm text-slate-600">
          Updates on submissions, editorial reviews, correction requests, payments, and renewals.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Inbox ({notifications.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              You have no notifications yet.
            </p>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-navy-900">{n.title}</span>
                      {!n.is_read && <Badge variant="royal">New</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{n.message}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatIstDateTime(n.created_at, true)}
                    </p>
                  </div>
                  {n.action_url && (
                    <Link
                      href={n.action_url}
                      className="shrink-0 text-xs font-semibold text-royal-600 hover:underline"
                    >
                      Open Details →
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
