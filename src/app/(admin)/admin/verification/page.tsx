import { ExternalLink, FileLock2 } from "lucide-react";
import { requireAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { VerificationStatusBadge } from "@/components/shared/status-badges";
import { VerificationReviewActions } from "@/components/admin/verification-review-actions";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminVerificationPage() {
  const ctx = await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const { data: requests } = await admin
    .from("verification_requests")
    .select(
      "*, profile:profiles(display_name, biznex_id), user:user_profiles!verification_requests_user_id_fkey(email, full_name), documents:verification_documents(*)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Verification Requests
        </h1>
        <p className="text-sm text-slate-600">
          Confidential review of private supporting documents. Public verification badges appear only upon approval.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{(requests ?? []).length} Application(s)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(requests ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No verification requests yet.
            </p>
          ) : (
            (requests ?? []).map((req) => {
              const prof = Array.isArray(req.profile) ? req.profile[0] : req.profile;
              const usr = Array.isArray(req.user) ? req.user[0] : req.user;
              const docs = (req.documents ?? []) as Array<{
                id: string;
                file_name: string;
                document_type: string;
                storage_path: string;
              }>;

              return (
                <div key={req.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy-900">
                        {(prof as { display_name?: string } | null)?.display_name}{" "}
                        <span className="font-mono text-xs text-slate-500">
                          ({(prof as { biznex_id?: string } | null)?.biznex_id})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Applicant: {(usr as { full_name?: string } | null)?.full_name} (
                        {(usr as { email?: string } | null)?.email}) · Submitted{" "}
                        {formatIstDateTime(req.created_at, true)}
                      </p>
                    </div>
                    <VerificationStatusBadge status={req.status} />
                  </div>

                  <p className="text-sm text-slate-700">{req.applicant_statement}</p>
                  {req.official_registration_number && (
                    <p className="text-xs text-slate-600">
                      <strong>Registration Ref:</strong> {req.official_registration_number}
                    </p>
                  )}

                  {docs.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {docs.map((doc) => (
                        <a
                          key={doc.id}
                          href={`/api/admin/verification/document-url?path=${encodeURIComponent(
                            doc.storage_path
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-navy-800 hover:bg-slate-100"
                        >
                          <FileLock2 className="h-3.5 w-3.5 text-royal-600" />
                          {doc.file_name} ({doc.document_type})
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  )}

                  {ctx.isAdmin && <VerificationReviewActions requestId={req.id} />}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
