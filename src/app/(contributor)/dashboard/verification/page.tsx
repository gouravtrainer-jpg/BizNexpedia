import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { VerificationRequestForm } from "@/components/forms/verification-request-form";
import { VerificationStatusBadge } from "@/components/shared/status-badges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function ContributorVerificationPage() {
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const [{ data: profiles }, { data: requests }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, biznex_id, verification_status")
      .eq("owner_user_id", ctx.userId)
      .is("deleted_at", null)
      .order("display_name"),
    supabase
      .from("verification_requests")
      .select("*, profile:profiles(display_name, biznex_id), documents:verification_documents(id, file_name, document_type)")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Optional Independent Verification
        </h1>
        <p className="text-sm text-slate-600">
          Verification confirms identity and institutional authenticity. It is optional and completely independent of paid listing plans.
        </p>
      </div>

      <VerificationRequestForm profiles={profiles ?? []} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Verification History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!requests || requests.length === 0 ? (
            <p className="text-sm text-slate-500">No verification applications submitted yet.</p>
          ) : (
            requests.map((req) => {
              const prof = Array.isArray(req.profile) ? req.profile[0] : req.profile;
              return (
                <div
                  key={req.id}
                  className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-navy-900">
                        {(prof as { display_name?: string } | null)?.display_name}
                      </span>{" "}
                      <span className="font-mono text-xs text-slate-500">
                        ({(prof as { biznex_id?: string } | null)?.biznex_id})
                      </span>
                    </div>
                    <VerificationStatusBadge status={req.status} />
                  </div>
                  <p className="text-xs text-slate-600">{req.applicant_statement}</p>
                  {req.more_info_request && (
                    <div className="rounded bg-amber-50 p-2.5 text-xs text-amber-900">
                      <strong>Reviewer Request:</strong> {req.more_info_request}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400">
                    Submitted: {formatIstDateTime(req.created_at, true)}
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
