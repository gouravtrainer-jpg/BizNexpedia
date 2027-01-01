import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, GitCompare, ShieldAlert, Sparkles, Stethoscope, Trophy, UserCheck } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { extractDoctorViewData } from "@/lib/profiles/doctor";
import { extractIndividualViewData } from "@/lib/profiles/individual";
import { extractBrandViewData } from "@/lib/profiles/brand";
import { toPublicBrandRegistration } from "@/lib/profiles/brand-registrations";
import { AdminBrandRegistrationsReview } from "@/components/admin/admin-brand-registrations-review";
import { IAC_PROFESSIONAL_CATEGORY_OPTIONS, extractIacViewData } from "@/lib/profiles/iac";
import {
  WKA_TALENT_CATEGORY_OPTIONS,
  extractWkaPrivateGuardianData,
  extractWkaPublicViewData,
} from "@/lib/profiles/wka";
import { AdminProfileCategoryOverride } from "@/components/admin/admin-profile-category-override";
import { getLatestProfileVerifiedDate } from "@/lib/subscriptions/account-entitlements";
import {
  buildLiveProfileSnapshot,
  computeProfileDiffs,
} from "@/lib/profiles/edit-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ProfileEditRequestActions } from "@/components/admin/profile-edit-request-actions";
import { ProfileReviewActions } from "@/components/admin/profile-review-actions";
import { PublicProfileView } from "@/components/public/profile-view";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EditorialStatusBadge,
  PaymentStatusBadge,
  PublicationStatusBadge,
  SubscriptionStatusBadge,
  VerificationStatusBadge,
} from "@/components/shared/status-badges";
import { formatIstDateTime } from "@/lib/india/constants";
import type {
  BrandRegistrationRecord,
  Category,
  CategoryField,
  Profile,
  ProfileEditRequestRecord,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminProfileDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireEditorialOrAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("*, category:categories(*), owner:user_profiles!profiles_owner_user_id_fkey(*)")
    .eq("id", id)
    .maybeSingle();

  if (!profile) {
    notFound();
  }

  const [
    { data: fieldValues },
    { data: sections },
    { data: media },
    { data: notes },
    { data: events },
    { data: revisions },
    { data: editRequestsData },
    { data: allCategories },
    { data: allCatFields },
    { data: brandRegistrationsData },
    liveSnapshot,
  ] = await Promise.all([
    admin.from("profile_field_values").select("*, field:category_fields(*)").eq("profile_id", id),
    admin.from("profile_sections").select("*").eq("profile_id", id).order("sort_order"),
    admin.from("profile_media").select("*").eq("profile_id", id).order("sort_order"),
    admin.from("correction_notes").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    admin.from("submission_events").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    admin.from("profile_revisions").select("id, revision_number, reason, created_at").eq("profile_id", id).order("revision_number", { ascending: false }),
    admin
      .from("profile_edit_requests")
      .select("*")
      .eq("profile_id", id)
      .order("created_at", { ascending: false }),
    admin.from("categories").select("*"),
    admin.from("category_fields").select("*"),
    admin
      .from("brand_registrations")
      .select("*")
      .eq("brand_profile_id", id)
      .order("sort_order"),
    buildLiveProfileSnapshot(admin, id),
  ]);

  const cat = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  const owner = Array.isArray(profile.owner) ? profile.owner[0] : profile.owner;
  const isDoctorProfile = (cat as { slug?: string } | null)?.slug === "doctor";
  const isIndividualProfile = (cat as { slug?: string } | null)?.slug === "individual";
  const isBrandProfile = (cat as { slug?: string } | null)?.slug === "brand";
  const isIacProfile = (cat as { slug?: string } | null)?.slug === "iac";
  const isWkaProfile = (cat as { slug?: string } | null)?.slug === "wka";
  const typedFieldValues =
    (fieldValues as Array<ProfileFieldValue & { field?: CategoryField | null }>) ?? [];

  const doctorReviewData = isDoctorProfile
    ? extractDoctorViewData(profile as Profile, typedFieldValues)
    : null;
  const individualReviewData = isIndividualProfile
    ? extractIndividualViewData(profile as Profile, typedFieldValues)
    : null;
  const brandReviewData = isBrandProfile
    ? extractBrandViewData(profile as Profile, typedFieldValues)
    : null;
  const brandRegistrations = isBrandProfile
    ? ((brandRegistrationsData as BrandRegistrationRecord[] | null) ?? [])
    : [];
  const iacReviewData = isIacProfile
    ? extractIacViewData(profile as Profile, typedFieldValues, {
        includeUnapprovedCustomCategory: true,
      })
    : null;
  const wkaReviewData = isWkaProfile
    ? extractWkaPublicViewData(profile as Profile, typedFieldValues, {
        includeUnapprovedCustomCategory: true,
      })
    : null;
  const wkaGuardianData = isWkaProfile
    ? extractWkaPrivateGuardianData(typedFieldValues)
    : null;

  const rawPendingCustomField = typedFieldValues.find(
    (fv) => fv.field?.field_key === "custom_category"
  )?.value_text;
  const lastVerifiedDate = await getLatestProfileVerifiedDate(id, profile.verification_status);
  const editRequests = (editRequestsData as ProfileEditRequestRecord[] | null) ?? [];
  const activeEditRequest =
    editRequests.find((r) =>
      ["pending", "approved", "submitted", "under_review", "changes_requested"].includes(r.status)
    ) ??
    editRequests[0] ??
    null;

  const categoryNameMap = new Map<string, string>(
    ((allCategories as Category[] | null) ?? []).map((c) => [c.id, c.singular_name])
  );

  const stagedSnapshot = activeEditRequest?.staged_snapshot_json ?? null;
  const diffs =
    liveSnapshot && stagedSnapshot
      ? computeProfileDiffs(liveSnapshot, stagedSnapshot, categoryNameMap)
      : [];

  let stagedPreviewProfile: Profile | null = null;
  let stagedPreviewCategory: Category | null = null;
  let stagedPreviewFieldValues: Array<ProfileFieldValue & { field?: CategoryField }> = [];
  let stagedPreviewSections: ProfileSection[] = [];
  let stagedPreviewMedia: ProfileMedia[] = [];

  if (stagedSnapshot) {
    stagedPreviewProfile = {
      ...(profile as Profile),
      ...stagedSnapshot.profile,
    };
    stagedPreviewCategory =
      ((allCategories as Category[] | null) ?? []).find(
        (c) => c.id === stagedSnapshot.profile.category_id
      ) ?? (cat as Category);

    const catFieldByKey = new Map(
      ((allCatFields as CategoryField[] | null) ?? [])
        .filter((cf) => cf.category_id === stagedSnapshot.profile.category_id)
        .map((cf) => [cf.field_key, cf])
    );

    stagedPreviewFieldValues = Object.entries(stagedSnapshot.fieldValues ?? {})
      .filter(([key]) => catFieldByKey.has(key))
      .map(([key, val], idx) => {
        const cf = catFieldByKey.get(key)!;
        return {
          id: `staged-fv-${idx}`,
          profile_id: id,
          field_id: cf.id,
          value_text:
            typeof val === "string" || typeof val === "number" || typeof val === "boolean"
              ? String(val)
              : null,
          value_json: Array.isArray(val) || (typeof val === "object" && val !== null) ? val : null,
          field: cf,
        };
      });

    stagedPreviewSections = (stagedSnapshot.sections ?? []).map((s, idx) => ({
      id: s.id || `staged-sec-${idx}`,
      profile_id: id,
      section_type: s.section_type,
      title: s.title,
      content: s.content,
      metadata_json: {},
      sort_order: s.sort_order ?? idx,
      is_visible: s.is_visible,
    }));

    stagedPreviewMedia = (stagedSnapshot.media ?? []).map((m) => ({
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
      uploaded_by: profile.owner_user_id,
      created_at: activeEditRequest?.created_at || profile.created_at,
    }));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/profiles"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Profiles
          </Link>
          <h1 className="mt-1 font-serif text-2xl font-bold text-navy-900">
            {profile.display_name} ({profile.biznex_id})
          </h1>
          <p className="text-xs text-slate-500">
            Contributor: {(owner as { full_name?: string; email?: string } | null)?.full_name} (
            {(owner as { email?: string } | null)?.email})
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <EditorialStatusBadge status={profile.editorial_status} />
          <PublicationStatusBadge status={profile.publication_status} />
          <PaymentStatusBadge status={profile.payment_status} />
          <VerificationStatusBadge status={profile.verification_status} />
          <SubscriptionStatusBadge status={profile.subscription_status} />
        </div>
      </div>

      {/* Post-Approval Edit Request & Reapproval Console */}
      {activeEditRequest && (
        <Card className="border-royal-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <ShieldAlert className="h-4 w-4 text-royal-600" />
                  Admin-Authorized Edit Request &amp; Reapproval Workflow
                </CardTitle>
                <CardDescription>
                  Existing public profile remains preserved at its last approved state until you approve the staged changes.
                </CardDescription>
              </div>
              <Badge variant="royal" className="uppercase">
                {activeEditRequest.status.replace(/_/g, " ")}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-navy-900">Edit Reason:</p>
                <p className="mt-0.5 text-slate-700">{activeEditRequest.request_reason}</p>
                {activeEditRequest.requested_changes && (
                  <>
                    <p className="mt-2 font-semibold text-navy-900">Intended Changes:</p>
                    <p className="mt-0.5 text-slate-700">{activeEditRequest.requested_changes}</p>
                  </>
                )}
              </div>
              <div className="space-y-1 text-slate-600">
                <p>
                  <span className="font-semibold">Requested:</span>{" "}
                  {formatIstDateTime(activeEditRequest.created_at, true)}
                </p>
                {activeEditRequest.previous_approval_at && (
                  <p>
                    <span className="font-semibold">Previous Approval:</span>{" "}
                    {formatIstDateTime(activeEditRequest.previous_approval_at, true)}
                  </p>
                )}
                {activeEditRequest.approved_at && (
                  <p>
                    <span className="font-semibold">Edit Unlocked:</span>{" "}
                    {formatIstDateTime(activeEditRequest.approved_at, true)}
                  </p>
                )}
                {activeEditRequest.submitted_at && (
                  <p>
                    <span className="font-semibold">Updated Submitted:</span>{" "}
                    {formatIstDateTime(activeEditRequest.submitted_at, true)}
                  </p>
                )}
                {activeEditRequest.rejection_reason && (
                  <p className="text-amber-900">
                    <span className="font-semibold">Last Decision / Feedback:</span>{" "}
                    {activeEditRequest.rejection_reason}
                  </p>
                )}
              </div>
            </div>

            <ProfileEditRequestActions
              requestId={activeEditRequest.id}
              status={activeEditRequest.status}
              isAdmin={ctx.isAdmin}
            />

            {stagedSnapshot &&
              ["approved", "changes_requested", "submitted", "under_review"].includes(
                activeEditRequest.status
              ) && (
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy-900">
                    <GitCompare className="h-4 w-4 text-royal-600" />
                    Previous Approved vs. Updated Changes Comparison ({diffs.length} changed field(s))
                  </p>
                  {diffs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No field differences detected yet between the live approved profile and the staged draft.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Field</th>
                            <th className="px-3 py-2">Current Live Approved Version</th>
                            <th className="px-3 py-2">Updated Version (Pending Reapproval)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {diffs.map((d) => (
                            <tr key={d.field}>
                              <td className="px-3 py-2 font-semibold text-navy-900">{d.label}</td>
                              <td className="max-w-xs whitespace-pre-wrap px-3 py-2 text-slate-600">
                                {d.previousValue}
                              </td>
                              <td className="max-w-xs whitespace-pre-wrap bg-emerald-50/50 px-3 py-2 font-medium text-emerald-950">
                                {d.updatedValue}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
          </CardContent>
        </Card>
      )}

      {doctorReviewData && (
        <Card className="border-royal-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <Stethoscope className="h-4 w-4 text-royal-600" />
                  Doctor Qualification &amp; Medical Registration Review
                </CardTitle>
                <CardDescription>
                  Review submitted qualification and statutory council registration details. Editorial approval does not automatically mark registration as Verified — formal Verification must be approved separately in Verification Review.
                </CardDescription>
              </div>
              <Badge variant="royal">Doctor / DOC</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Medical Qualification</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {doctorReviewData.medicalQualification || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Specialization</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {doctorReviewData.specialization || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Total Experience</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {doctorReviewData.experienceYears ? `${doctorReviewData.experienceYears} years` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
              <p className="font-semibold uppercase tracking-wide text-amber-800">Medical Registration Number</p>
              <p className="mt-1 font-mono text-sm font-semibold text-navy-900">
                {doctorReviewData.medicalRegistrationNumber || "Not provided"}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
              <p className="font-semibold uppercase tracking-wide text-amber-800">Medical Registration Council</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {doctorReviewData.medicalRegistrationCouncil || "Not provided"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Hospital / Clinic &amp; Mode</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {doctorReviewData.hospitalClinicName || "—"}
                {doctorReviewData.consultationMode ? ` (${doctorReviewData.consultationMode})` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2 lg:col-span-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Declaration &amp; Verification Rule</p>
              <p className="mt-1 text-slate-700">
                Declaration accepted: <strong>{doctorReviewData.declarationAccepted ? "Yes" : "No"}</strong> ·{" "}
                Independent Verification status: <strong className="uppercase">{profile.verification_status}</strong>
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {isBrandProfile && (
        <AdminBrandRegistrationsReview
          profileId={id}
          registrations={brandRegistrations}
          isAdmin={ctx.isAdmin}
        />
      )}

      {individualReviewData && (
        <Card className="border-royal-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <UserCheck className="h-4 w-4 text-royal-600" />
                  Individual Profile &amp; Credentials Review
                </CardTitle>
                <CardDescription>
                  Review submitted classification, qualifications, experience entries, services, books, and projects.
                </CardDescription>
              </div>
              <Badge variant="royal">Individual / IND</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Category &amp; Role</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {individualReviewData.professionalCategory || "—"} · {individualReviewData.currentRoleTitle || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Employment &amp; Mode</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {individualReviewData.employmentType || "—"} · {individualReviewData.workingMode || "—"}
                {individualReviewData.experienceYears ? ` (${individualReviewData.experienceYears} yrs)` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Services &amp; Collaboration</p>
              <p className="mt-1 text-navy-900">
                Services: <strong>{individualReviewData.servicesOffered.length}</strong>{" "}
                {individualReviewData.servicesOffered.length > 0
                  ? `(${individualReviewData.servicesOffered.join(", ")})`
                  : ""}
                {" · "}Collab:{" "}
                <strong>
                  {individualReviewData.availableForCollaboration
                    ? `Yes (${individualReviewData.collaborationTypes.join(", ") || "Open"})`
                    : "No"}
                </strong>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Qualifications ({individualReviewData.qualifications.length})</p>
              <p className="mt-1 text-navy-900">
                {individualReviewData.qualifications.length > 0
                  ? individualReviewData.qualifications
                      .map((q) => `${q.qualificationName}${q.completionYear ? ` (${q.completionYear})` : ""}`)
                      .join("; ")
                  : individualReviewData.legacyEducationSummary || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Experience ({individualReviewData.experiences.length})</p>
              <p className="mt-1 text-navy-900">
                {individualReviewData.experiences.length > 0
                  ? individualReviewData.experiences
                      .map(
                        (e) =>
                          `${e.designation} @ ${e.organizationName} (${e.startYear || "?"}–${
                            e.currentlyWorking ? "Present" : e.endYear || "?"
                          })`
                      )
                      .join("; ")
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Books, Projects &amp; Stats</p>
              <p className="mt-1 text-navy-900">
                Books: <strong>{individualReviewData.booksAuthored.length}</strong> · Projects:{" "}
                <strong>{individualReviewData.projects.length}</strong> · Workshops:{" "}
                <strong>{individualReviewData.workshopsConducted || "0"}</strong>
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {isBrandProfile && (
        <AdminBrandRegistrationsReview
          profileId={id}
          registrations={brandRegistrations}
          isAdmin={ctx.isAdmin}
        />
      )}

      {brandReviewData && (
        <Card className="border-royal-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <Building2 className="h-4 w-4 text-royal-600" />
                  Brand Profile, Leadership &amp; Official Sources Review
                </CardTitle>
                <CardDescription>
                  Editorial verification of brand identity, ownership, offerings, claims, and official links.
                </CardDescription>
              </div>
              <Badge variant="royal">Brand / BRD</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Category &amp; Legal Entity</p>
              <p className="mt-1 text-sm font-medium text-navy-900">
                {brandReviewData.brandCategory || "—"}
                {brandReviewData.legalCompanyName ? ` · ${brandReviewData.legalCompanyName}` : ""}
                {brandReviewData.ownershipType ? ` (${brandReviewData.ownershipType})` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Origin &amp; Presence</p>
              <p className="mt-1 text-navy-900">
                Origin:{" "}
                <strong>
                  {[brandReviewData.originCity, brandReviewData.originState, brandReviewData.originCountry]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </strong>
                {" · "}Scale: <strong>{brandReviewData.marketPresence || "—"}</strong>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Leadership &amp; Portfolio</p>
              <p className="mt-1 text-navy-900">
                Founders: <strong>{brandReviewData.founders.length}</strong> · Executives:{" "}
                <strong>{brandReviewData.leadership.length}</strong> · Products:{" "}
                <strong>{brandReviewData.products.length}</strong> · Services:{" "}
                <strong>{brandReviewData.services.length}</strong>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold uppercase tracking-wide text-slate-500">Authority &amp; Network</p>
              <p className="mt-1 text-navy-900">
                Awards: <strong>{brandReviewData.awards.length}</strong> · Certs:{" "}
                <strong>{brandReviewData.certifications.length}</strong> · Franchise:{" "}
                <strong>{brandReviewData.availableForFranchise ? "Yes" : "No"}</strong> · Dealership:{" "}
                <strong>{brandReviewData.availableForDealership ? "Yes" : "No"}</strong>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <p className="font-semibold uppercase tracking-wide text-slate-500">
                Verification &amp; Official References ({brandReviewData.officialReferences.length})
              </p>
              <p className="mt-1 text-navy-900">
                Verification Status: <strong className="uppercase">{profile.verification_status}</strong>
                {lastVerifiedDate ? ` · Last Verified: ${formatIstDateTime(lastVerifiedDate, true)}` : ""}
                {brandReviewData.officialReferences.length > 0
                  ? ` · Sources: ${brandReviewData.officialReferences.join(", ")}`
                  : " · No official reference links submitted"}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {isBrandProfile && (
        <AdminBrandRegistrationsReview
          profileId={id}
          registrations={brandRegistrations}
          isAdmin={ctx.isAdmin}
        />
      )}

      {iacReviewData && (
        <Card className="border-amber-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  IAC Profile Review Summary
                </CardTitle>
                <CardDescription>
                  Review creative category selection, custom category requests, repeatable entries, and profile links.
                </CardDescription>
              </div>
              <Badge variant="gold">IAC</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Category</p>
                <p className="mt-1 font-medium text-navy-900">
                  {iacReviewData.professionalCategoryDisplay}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Expertise</p>
                <p className="mt-1 font-medium text-navy-900">
                  {iacReviewData.areaOfExpertise || "—"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Repeatable Counts</p>
                <p className="mt-1 text-navy-900">
                  Works: <strong>{iacReviewData.featuredWork.length}</strong> · Awards:{" "}
                  <strong>{iacReviewData.achievements.length}</strong> · Media:{" "}
                  <strong>{iacReviewData.mediaPublications.length}</strong>
                </p>
              </div>
            </div>
            {ctx.isAdmin && (
              <AdminProfileCategoryOverride
                profileId={id}
                initialLabel={iacReviewData.professionalCategoryDisplay}
                pendingCustomLabel={rawPendingCustomField || undefined}
                options={IAC_PROFESSIONAL_CATEGORY_OPTIONS}
              />
            )}
          </CardContent>
        </Card>
      )}

      {wkaReviewData && (
        <Card className="border-emerald-200 bg-white">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                  <Trophy className="h-4 w-4 text-emerald-600" />
                  WKA Review &amp; Private Parent / Guardian Consent
                </CardTitle>
                <CardDescription>
                  Confidential guardian consent record — strictly hidden from public pages, search indexes, and SEO metadata.
                </CardDescription>
              </div>
              <Badge variant="success">WKA · Private Guardian Record</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Category &amp; Birth Year</p>
                <p className="mt-1 font-medium text-navy-900">
                  {wkaReviewData.talentCategoryDisplay} · Born {wkaReviewData.birthYear || "—"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Area of Excellence</p>
                <p className="mt-1 font-medium text-navy-900">
                  {wkaReviewData.areaOfExcellence || "—"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Repeatable Counts</p>
                <p className="mt-1 text-navy-900">
                  Awards: <strong>{wkaReviewData.achievements.length}</strong> · Showcase:{" "}
                  <strong>{wkaReviewData.talentShowcase.length}</strong> · Media:{" "}
                  <strong>{wkaReviewData.mediaPublications.length}</strong>
                </p>
              </div>
            </div>

            {wkaGuardianData && (
              <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <p className="font-semibold uppercase tracking-wide text-amber-900">
                    Parent / Guardian Name
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-navy-900">
                    {wkaGuardianData.guardianName || "Missing"}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-wide text-amber-900">Relationship</p>
                  <p className="mt-0.5 font-medium text-navy-900">
                    {wkaGuardianData.relationship || "—"}
                    {wkaGuardianData.relationshipOther
                      ? ` (${wkaGuardianData.relationshipOther})`
                      : ""}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-wide text-amber-900">
                    Guardian Contact (Private)
                  </p>
                  <p className="mt-0.5 font-mono text-navy-900">
                    {wkaGuardianData.guardianEmail || "—"} · {wkaGuardianData.guardianMobile || "—"}
                  </p>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <span className="mr-4">
                    Profile Consent:{" "}
                    <strong>{wkaGuardianData.profileConsent ? "Granted" : "Missing"}</strong>
                  </span>
                  <span>
                    Image Consent:{" "}
                    <strong>{wkaGuardianData.imageConsent ? "Granted" : "Missing"}</strong>
                  </span>
                </div>
              </div>
            )}

            {ctx.isAdmin && (
              <AdminProfileCategoryOverride
                profileId={id}
                initialLabel={wkaReviewData.talentCategoryDisplay}
                pendingCustomLabel={rawPendingCustomField || undefined}
                options={WKA_TALENT_CATEGORY_OPTIONS}
              />
            )}
          </CardContent>
        </Card>
      )}

      <ProfileReviewActions
        profileId={id}
        editorialStatus={profile.editorial_status}
        publicationStatus={profile.publication_status}
        isFeatured={profile.is_featured}
        isAdmin={ctx.isAdmin}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Correction Notes &amp; Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {(notes ?? []).map((n) => (
              <div key={n.id} className="rounded border border-amber-200 bg-amber-50 p-2.5">
                <span className="font-semibold">{n.field_key || "General"}:</span> {n.note}{" "}
                <span className="text-slate-500">
                  ({n.is_resolved ? "Resolved" : "Open"} · {formatIstDateTime(n.created_at, true)})
                </span>
              </div>
            ))}
            {(events ?? []).map((ev) => (
              <div key={ev.id} className="border-l-2 border-slate-300 pl-2.5">
                <p className="font-semibold text-navy-900">
                  {ev.event_type} ({ev.from_status || "—"} → {ev.to_status || "—"})
                </p>
                {ev.note && <p className="text-slate-600">{ev.note}</p>}
                <p className="text-[11px] text-slate-400">
                  {formatIstDateTime(ev.created_at, true)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Revision Snapshots &amp; Edit History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(revisions ?? []).length === 0 ? (
              <p className="text-slate-500">No revisions recorded yet.</p>
            ) : (
              (revisions ?? []).map((rev) => (
                <div key={rev.id} className="flex justify-between rounded border border-slate-100 p-2">
                  <span className="font-medium">
                    Revision #{rev.revision_number} — {rev.reason}
                  </span>
                  <span className="text-slate-500">{formatIstDateTime(rev.created_at, true)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {stagedPreviewProfile &&
        stagedPreviewCategory &&
        ["submitted", "under_review"].includes(activeEditRequest?.status ?? "") && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-royal-700">
              Staged Update Preview (Pending Reapproval — Not Public Yet)
            </p>
            <div className="overflow-x-clip rounded-xl border-2 border-royal-300 bg-white">
              <PublicProfileView
                profile={stagedPreviewProfile}
                category={stagedPreviewCategory}
                fieldValues={stagedPreviewFieldValues}
                sections={stagedPreviewSections}
                media={stagedPreviewMedia}
                isPreview
              />
            </div>
          </div>
        )}

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Current Live / Baseline Profile
        </p>
        <div className="overflow-x-clip rounded-xl border border-slate-200 bg-white">
          <PublicProfileView
            profile={profile as Profile}
            category={cat as Category}
            fieldValues={(fieldValues as Array<ProfileFieldValue & { field?: CategoryField }>) ?? []}
            sections={(sections as ProfileSection[]) ?? []}
            media={(media as ProfileMedia[]) ?? []}
            brandRegistrations={brandRegistrations.map(toPublicBrandRegistration)}
            lastVerifiedDate={lastVerifiedDate}
            isPreview
          />
        </div>
      </div>
    </div>
  );
}
