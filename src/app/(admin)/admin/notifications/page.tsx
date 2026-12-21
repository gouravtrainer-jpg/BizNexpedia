import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const { data: items } = await admin
    .from("notifications")
    .select("*, user:user_profiles(email)")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Platform Notifications Log
        </h1>
        <p className="text-sm text-slate-600">
          In-app notifications and optional email delivery status across contributors.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Dispatches ({(items ?? []).length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Recipient</th>
                  <th className="pb-3 pr-4">Title & Message</th>
                  <th className="pb-3 pr-4">Email Status</th>
                  <th className="pb-3">Sent (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(items ?? []).map((n) => {
                  const usr = Array.isArray(n.user) ? n.user[0] : n.user;
                  return (
                    <tr key={n.id}>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {(usr as { email?: string } | null)?.email}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-navy-900">{n.title}</p>
                        <p className="text-xs text-slate-500">{n.message}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={n.email_status === "sent" ? "success" : "neutral"}>
                          {n.email_status}
                        </Badge>
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {formatIstDateTime(n.created_at, true)}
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
