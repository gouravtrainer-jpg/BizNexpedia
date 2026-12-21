import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const { data: logs } = await admin
    .from("audit_logs")
    .select("*, actor:user_profiles(email)")
    .order("created_at", { ascending: false })
    .limit(150);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Security & Editorial Audit Logs
        </h1>
        <p className="text-sm text-slate-600">
          Immutable log of submissions, editorial decisions, publication toggles, payments, and role changes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{(logs ?? []).length} Recent Events</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="pb-3 pr-4">Timestamp (IST)</th>
                  <th className="pb-3 pr-4">Actor</th>
                  <th className="pb-3 pr-4">Action</th>
                  <th className="pb-3 pr-4">Entity</th>
                  <th className="pb-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(logs ?? []).map((log) => {
                  const actor = Array.isArray(log.actor) ? log.actor[0] : log.actor;
                  return (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-slate-500">
                        {formatIstDateTime(log.created_at, true)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="font-medium text-navy-900">
                          {(actor as { email?: string } | null)?.email || log.actor_role}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-royal-700">
                        {log.action}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        {log.entity_type} {log.entity_id ? `(${String(log.entity_id).slice(0, 8)}...)` : ""}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-500">
                        {JSON.stringify(log.details_json)}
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
