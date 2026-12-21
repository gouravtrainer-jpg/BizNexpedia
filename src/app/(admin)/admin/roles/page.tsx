import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RoleToggleControls } from "@/components/admin/role-toggle-controls";

export const dynamic = "force-dynamic";

export default async function AdminRolesPage() {
  const ctx = await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const { data: users } = await admin
    .from("user_profiles")
    .select("id, full_name, email, roles:user_roles!user_roles_user_id_fkey(role)")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Roles & Permissions
        </h1>
        <p className="text-sm text-slate-600">
          Role-Based Access Control (RBAC). Only Super Administrators can grant or revoke editor and admin roles.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Role Matrix</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">User</th>
                  <th className="pb-3 pr-4">Current Roles</th>
                  <th className="pb-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(users ?? []).map((u) => {
                  const roleList = ((u.roles ?? []) as Array<{ role: string }>).map((r) => r.role);
                  return (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-navy-900">{u.full_name || "—"}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {roleList.map((r) => (
                            <Badge key={r} variant={r === "super_admin" ? "gold" : "royal"}>
                              {r}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex justify-end">
                          <RoleToggleControls
                            userId={u.id}
                            currentRoles={roleList}
                            isSuperAdmin={ctx.isSuperAdmin}
                          />
                        </div>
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
