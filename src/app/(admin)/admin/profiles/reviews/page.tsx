import Link from "next/link";
import { redirect } from "next/navigation";
import { Star } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileReviewModerationControls } from "@/components/admin/profile-review-moderation-controls";
import { formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminProfileReviewsPage() {
  const ctx = await requireEditorialOrAdminUser();
  if (!ctx.isAdmin) {
    redirect("/admin");
  }

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const { data: reviews } = await db
    .from("reviews")
    .select(
      "*, profile:profiles(display_name, slug), reviewer:user_profiles!reviews_author_user_id_fkey(full_name, email)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Profile Reviews Moderation
        </h1>
        <p className="text-sm text-slate-600">
          Moderate paid-plan member reviews submitted on published encyclopedia profiles.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Star className="h-4 w-4 text-gold-500" />
            {(reviews ?? []).length} Profile Review(s)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(reviews ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No profile reviews submitted yet.
            </p>
          ) : (
            (reviews ?? []).map((r) => {
              const prof = Array.isArray(r.profile) ? r.profile[0] : r.profile;
              const usr = Array.isArray(r.reviewer) ? r.reviewer[0] : r.reviewer;
              const profObj = prof as { display_name?: string; slug?: string } | null;
              return (
                <div key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {(usr as { full_name?: string } | null)?.full_name || "Paid Member"} ·{" "}
                        {r.rating}/5★
                      </p>
                      <p className="text-xs text-slate-500">
                        Profile:{" "}
                        {profObj?.slug ? (
                          <Link
                            href={`/profiles/${profObj.slug}`}
                            className="font-medium text-royal-600 hover:underline"
                          >
                            {profObj.display_name}
                          </Link>
                        ) : (
                          r.profile_id
                        )}{" "}
                        · {formatIstDateTime(r.created_at, true)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        r.status === "approved"
                          ? "success"
                          : r.status === "rejected"
                          ? "danger"
                          : "warning"
                      }
                    >
                      {r.status}
                    </Badge>
                  </div>
                  {r.title && <p className="text-sm font-medium text-navy-800">{r.title}</p>}
                  {r.body && <p className="text-sm text-slate-700">{r.body}</p>}
                  <ProfileReviewModerationControls reviewId={r.id} />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
