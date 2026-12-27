import { notFound } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { getLatestProfileVerifiedDate } from "@/lib/subscriptions/account-entitlements";
import { createClient } from "@/lib/supabase/server";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstDateTime } from "@/lib/india/constants";
import type {
  Category,
  CategoryField,
  CorrectionNote,
  Profile,
  ProfileEditRequestRecord,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function EditProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || (profile.owner_user_id !== ctx.userId && !ctx.isAdmin)) {
    notFound();
  }

  const [
    { data: categories },
    { data: fields },
    { data: fieldVals },
    { data: sections },
    { data: media },
    { data: notes },
    { data: events },
    { data: revisions },
    { data: editRequestsData },
  ] = await Promise.all([
    supabase.from("categories").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("category_fields").select("*").order("sort_order"),
    supabase
      .from("profile_field_values")
      .select("*, field:category_fields(field_key)")
      .eq("profile_id", id),
    supabase.from("profile_sections").select("*").eq("profile_id", id).order("sort_order"),
    supabase.from("profile_media").select("*").eq("profile_id", id).order("sort_order"),
    supabase
      .from("correction_notes")
      .select("*")
      .eq("profile_id", id)
      .eq("is_resolved", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("submission_events")
      .select("*")
      .eq("profile_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("profile_revisions")
      .select("id, revision_number, reason, created_at")
      .eq("profile_id", id)
      .order("revision_number", { ascending: false }),
    supabase
      .from("profile_edit_requests")
      .select("*")
      .eq("profile_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const initialFieldValues: Record<string, unknown> = {};
  for (const row of fieldVals ?? []) {
    const fieldObj = Array.isArray(row.field) ? row.field[0] : row.field;
    const key = (fieldObj as { field_key?: string } | null)?.field_key;
    if (key) {
      initialFieldValues[key] = row.value_json ?? row.value_text ?? "";
    }
  }

  const editRequestHistory = (editRequestsData as ProfileEditRequestRecord[] | null) ?? [];
  const latestEditRequest = editRequestHistory[0] ?? null;
  const editStatus = resolveContributorProfileEditStatus(profile.editorial_status, latestEditRequest);
  const lastVerifiedDate = await getLatestProfileVerifiedDate(id, profile.verification_status);

  let effectiveProfile = profile as Profile;
  let effectiveFieldValues = initialFieldValues;
  let effectiveSections = (sections as ProfileSection[]) ?? [];
  let effectiveMedia = (media as ProfileMedia[]) ?? [];

  if (
    latestEditRequest?.staged_snapshot_json &&
    (editStatus.isStagedEdit ||
      latestEditRequest.status === "submitted" ||
      latestEditRequest.status === "under_review")
  ) {
    const snap = latestEditRequest.staged_snapshot_json;
    effectiveProfile = {
      ...effectiveProfile,
      ...snap.profile,
    };
    effectiveFieldValues = snap.fieldValues ?? initialFieldValues;
    effectiveSections = (snap.sections ?? []).map((s, idx) => ({
      id: s.id || `staged-${idx}`,
      profile_id: id,
      section_type: s.section_type,
      title: s.title,
      content: s.content,
      metadata_json: {},
      sort_order: s.sort_order ?? idx,
      is_visible: s.is_visible,
    }));
    effectiveMedia = (snap.media ?? []).map((m) => ({
      id: m.id,
      profile_id: id,
      media_type: m.media_type,
      storage_bucket: m.storage_bucket,
      storage_path: m.storage_path,
      public_url: m.public_url,
      alt_text: m.alt_text,
      caption: "",
      sort_order: m.sort_order,
      mime_type: m.mime_type || "image/jpeg",
      file_size_bytes: m.file_size_bytes || 0,
      uploaded_by: effectiveProfile.owner_user_id,
      created_at: latestEditRequest?.created_at || effectiveProfile.created_at,
    }));
  }

  return (
    <div className="space-y-8">
      <DynamicProfileEditor
        categories={(categories as Category[]) ?? []}
        categoryFields={(fields as CategoryField[]) ?? []}
        initialProfile={effectiveProfile}
        initialFieldValues={effectiveFieldValues}
        initialSections={effectiveSections}
        initialMedia={effectiveMedia}
        correctionNotes={(notes as CorrectionNote[]) ?? []}
        latestEditRequest={latestEditRequest}
        editRequestHistory={editRequestHistory}
        lastVerifiedDate={lastVerifiedDate}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Submission & Review History</CardTitle>
          </CardHeader>
          <CardContent>
            {!events || events.length === 0 ? (
              <p className="text-sm text-slate-500">No workflow events yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {events.map((ev) => (
                  <li key={ev.id} className="border-l-2 border-royal-300 pl-3">
                    <p className="font-medium text-navy-900">
                      {ev.event_type.replace(/_/g, " ")}
                      {ev.to_status ? ` → ${ev.to_status}` : ""}
                    </p>
                    {ev.note && <p className="text-xs text-slate-600">{ev.note}</p>}
                    <p className="text-[11px] text-slate-400">
                      {formatIstDateTime(ev.created_at, true)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Saved Revisions</CardTitle>
          </CardHeader>
          <CardContent>
            {!revisions || revisions.length === 0 ? (
              <p className="text-sm text-slate-500">
                Revisions are automatically archived each time you submit or resubmit.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {revisions.map((rev) => (
                  <li
                    key={rev.id}
                    className="flex items-center justify-between rounded-md border border-slate-100 p-2.5"
                  >
                    <span className="font-medium text-navy-900">
                      Revision #{rev.revision_number} ({rev.reason})
                    </span>
                    <span className="text-xs text-slate-500">
                      {formatIstDateTime(rev.created_at, true)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
