import {
  Award,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  FolderGit2,
  Globe,
  GraduationCap,
  Handshake,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ContactTrackLink } from "@/components/public/contact-track-link";
import { ProfileReviewsSection } from "@/components/public/profile-reviews-section";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { extractDoctorViewData } from "@/lib/profiles/doctor";
import { extractIndividualViewData } from "@/lib/profiles/individual";
import { sanitizeExternalUrl } from "@/lib/utils";
import type {
  AccountType,
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
  PublicProfileReview,
} from "@/types/database";

interface PublicProfileViewProps {
  profile: Profile;
  category?: Category | null;
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>;
  sections: ProfileSection[];
  media: ProfileMedia[];
  isPreview?: boolean;
  canDisplayPremiumContact?: boolean;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  onContactTrackProfileId?: string;
  profileReviews?: {
    isAuthenticated: boolean;
    isOwnProfile: boolean;
    canSubmitPaidReview: boolean;
    initialReviews: PublicProfileReview[];
    initialMyReview?: PublicProfileReview | null;
  };
}

function buildWhatsappHref(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const url = sanitizeExternalUrl(trimmed);
  if (url) return url;
  const digits = trimmed.replace(/[^0-9]/g, "");
  return digits.length >= 6 ? `https://wa.me/${digits}` : null;
}

export function PublicProfileView({
  profile,
  category,
  fieldValues,
  sections,
  media,
  isPreview = false,
  canDisplayPremiumContact = true,
  accountType,
  isPremiumActive = false,
  profileReviews,
}: PublicProfileViewProps) {
  const safeCoverUrl = sanitizeExternalUrl(profile.cover_url);
  const safeWebsite = canDisplayPremiumContact ? sanitizeExternalUrl(profile.website_url) : null;
  const whatsappHref = canDisplayPremiumContact
    ? buildWhatsappHref(profile.social_links?.whatsapp)
    : null;
  const googleMapsHref = canDisplayPremiumContact
    ? sanitizeExternalUrl(profile.social_links?.google_maps)
    : null;
  const gallery = media.filter((m) => m.media_type === "gallery");
  const isVerified = profile.verification_status === "verified";
  const categorySlug = category?.slug ?? "business";
  const isPersonProfile = categorySlug === "individual" || categorySlug === "doctor";
  const publicFields = fieldValues.filter((fv) => {
    if (!fv.field?.is_public) return false;
    if (Array.isArray(fv.value_json)) return fv.value_json.length > 0;
    return Boolean(fv.value_text && fv.value_text.trim().length > 0);
  });

  const doctorData =
    categorySlug === "doctor" ? extractDoctorViewData(profile, publicFields) : null;
  const individualData =
    categorySlug === "individual" ? extractIndividualViewData(profile, publicFields) : null;

  const socialEntries = canDisplayPremiumContact
    ? Object.entries(profile.social_links ?? {})
        .filter(([platform]) => platform !== "whatsapp" && platform !== "google_maps")
        .map(([platform, url]) => ({
          platform,
          url: sanitizeExternalUrl(typeof url === "string" ? url : ""),
        }))
        .filter((item): item is { platform: string; url: string } => Boolean(item.url))
    : [];

  const fullLocation = (
    canDisplayPremiumContact
      ? [
          profile.address_line1,
          profile.address_line2,
          profile.city,
          profile.district,
          profile.state,
          profile.pin_code,
          profile.country,
        ]
      : [profile.city, profile.state, profile.country]
  )
    .filter(Boolean)
    .join(", ");

  return (
    <div className="bg-slate-50 pb-16">
      {isPreview && (
        <div
          className={
            profile.publication_status === "published"
              ? "border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-xs font-medium text-emerald-900"
              : "border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900"
          }
        >
          {profile.publication_status === "published"
            ? "Contributor Preview — Showing your live published profile (analytics tracking paused in preview mode)."
            : `Preview Mode (${profile.editorial_status.replace(/_/g, " ")}) — This profile is private until approved and published by BizNexpedia editors.`}
        </div>
      )}

      {/* Cover Banner */}
      <div className="relative h-48 w-full bg-gradient-to-r from-navy-900 via-navy-800 to-royal-900 sm:h-64">
        {safeCoverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeCoverUrl}
            alt={`${profile.display_name} cover banner`}
            className="h-full w-full object-cover opacity-85"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-navy-900/70 to-transparent" />
      </div>

      <div className="mx-auto -mt-14 max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Identity Header Card */}
        <Card className="relative overflow-hidden border-slate-200 shadow-md">
          <CardContent className="p-6 sm:p-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <MemberAvatar
                  src={profile.logo_url}
                  name={profile.display_name}
                  accountType={accountType ?? (isPersonProfile ? "individual" : "business")}
                  isPremiumActive={isPremiumActive}
                  size="xl"
                  shape={isPersonProfile ? "circle" : "rounded"}
                />

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="royal">{category?.singular_name || "Profile"}</Badge>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      ID: {profile.biznex_id}
                    </Badge>
                    {isVerified && (
                      <Badge variant="gold" className="gap-1">
                        <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
                        Verified Profile
                      </Badge>
                    )}
                    {profile.publication_status === "published" && (
                      <Badge variant="success">Published Entry</Badge>
                    )}
                  </div>

                  <h1 className="mt-2 font-serif text-3xl font-bold text-navy-900 sm:text-4xl">
                    {profile.display_name}
                  </h1>

                  {profile.tagline && (
                    <p className="mt-1 text-base text-slate-600">{profile.tagline}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500">
                    {profile.primary_industry_or_role && (
                      <span className="font-semibold text-navy-800">
                        {profile.primary_industry_or_role}
                      </span>
                    )}
                    {(profile.city || profile.state) && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-royal-600" />
                        {[profile.city, profile.state, profile.country]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    )}
                    {profile.established_year && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {isPersonProfile ? "Active since" : "Established"}{" "}
                        {profile.established_year}
                      </span>
                    )}
                    {doctorData?.experienceYears && (
                      <span className="inline-flex items-center gap-1">
                        <Stethoscope className="h-3.5 w-3.5 text-royal-600" />
                        {doctorData.experienceYears}+ years clinical experience
                      </span>
                    )}
                    {individualData?.professionalCategory && (
                      <Badge variant="neutral">{individualData.professionalCategory}</Badge>
                    )}
                    {individualData?.employmentType && (
                      <Badge variant="outline">{individualData.employmentType}</Badge>
                    )}
                    {individualData?.workingMode && (
                      <Badge variant="royal">{individualData.workingMode}</Badge>
                    )}
                    {individualData?.experienceYears && (
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5 text-royal-600" />
                        {individualData.experienceYears}+ years experience
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {safeWebsite && (
                <ContactTrackLink
                  profileId={profile.id}
                  isPreview={isPreview}
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-royal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-royal-700"
                >
                  <Globe className="h-4 w-4" />
                  {categorySlug === "individual" ? "Website / Portfolio" : "Official Website"}
                  <ExternalLink className="h-3.5 w-3.5" />
                </ContactTrackLink>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Main Content Grid — adapts subtly by category context */}
        <div className="mt-8 grid gap-8 lg:grid-cols-3">
          {/* Left 2 Columns: Encyclopedia Knowledge Body */}
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-xl">
                  {categorySlug === "doctor"
                    ? "Professional Biography"
                    : categorySlug === "individual"
                    ? "Biography & Overview"
                    : categorySlug === "institution"
                    ? "Institutional Overview"
                    : "Overview"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm leading-relaxed text-slate-700">
                <p className="whitespace-pre-line text-justify font-medium leading-relaxed text-navy-900">
                  {profile.overview || "No overview provided yet."}
                </p>
                {profile.description && (
                  <p className="whitespace-pre-line border-t border-slate-100 pt-4 text-justify leading-relaxed text-slate-600">
                    {profile.description}
                  </p>
                )}
              </CardContent>
            </Card>

            {doctorData ? (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 font-serif text-xl">
                      <Stethoscope className="h-5 w-5 text-royal-600" />
                      Clinical Qualifications &amp; Practice
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-5 sm:grid-cols-2">
                    {doctorData.medicalQualification && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Medical Qualification
                        </p>
                        <p className="mt-1 text-sm font-medium text-navy-900">
                          {doctorData.medicalQualification}
                        </p>
                      </div>
                    )}
                    {doctorData.specialization && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Specialization
                        </p>
                        <p className="mt-1 text-sm font-medium text-navy-900">
                          {doctorData.specialization}
                        </p>
                      </div>
                    )}
                    {doctorData.experienceYears && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Experience
                        </p>
                        <p className="mt-1 text-sm text-navy-900">
                          {doctorData.experienceYears} years
                        </p>
                      </div>
                    )}
                    {doctorData.consultationMode && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Consultation Mode
                        </p>
                        <div className="mt-1">
                          <Badge variant="royal">{doctorData.consultationMode}</Badge>
                        </div>
                      </div>
                    )}
                    {doctorData.hospitalClinicName && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Hospital / Clinic
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-navy-900">
                          <Building2 className="h-4 w-4 text-royal-600" />
                          {doctorData.hospitalClinicName}
                        </p>
                      </div>
                    )}
                    {doctorData.currentDesignation && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Designation
                        </p>
                        <p className="mt-1 text-sm text-navy-900">
                          {doctorData.currentDesignation}
                        </p>
                      </div>
                    )}
                    {(doctorData.practiceAddress || doctorData.practiceCity) && (
                      <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Practice Location
                        </p>
                        <p className="mt-1 text-sm text-navy-900">
                          {[doctorData.practiceAddress, doctorData.practiceCity, profile.state, profile.country]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                    )}
                    {doctorData.languages.length > 0 && (
                      <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Languages Spoken
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {doctorData.languages.map((lang) => (
                            <Badge key={lang} variant="neutral">
                              {lang}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {doctorData.achievements && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Award className="h-5 w-5 text-gold-600" />
                        Achievements &amp; Contributions
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="whitespace-pre-line text-justify text-sm leading-relaxed text-slate-700">
                        {doctorData.achievements}
                      </p>
                    </CardContent>
                  </Card>
                )}

                {doctorData.publications.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <BookOpen className="h-5 w-5 text-royal-600" />
                        Books &amp; Publications
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      {doctorData.publications.map((pub, idx) => (
                        <div
                          key={`${pub.name}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm"
                        >
                          <span className="font-medium text-navy-900">{pub.name}</span>
                          {pub.link && (
                            <a
                              href={pub.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                            >
                              View Publication <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 font-serif text-xl">
                      <Handshake className="h-5 w-5 text-royal-600" />
                      Collaboration Availability
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-sm">
                    <p className="font-medium text-navy-900">
                      {doctorData.availableForCollaboration
                        ? "Available for professional medical collaborations"
                        : "Currently not accepting new collaboration requests"}
                    </p>
                    {doctorData.availableForCollaboration && doctorData.collaborationTypes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {doctorData.collaborationTypes.map((cType) => (
                          <Badge key={cType} variant="royal">
                            {cType}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : individualData ? (
              <>
                {/* Individual Specialization, Core Skills & Subjects */}
                {(individualData.currentRoleTitle ||
                  individualData.affiliatedOrganisation ||
                  individualData.specializations.length > 0 ||
                  individualData.coreSkills.length > 0 ||
                  individualData.subjectsTopics.length > 0 ||
                  individualData.languages.length > 0) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Briefcase className="h-5 w-5 text-royal-600" />
                        Professional Details &amp; Specialization
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-5 sm:grid-cols-2">
                      {individualData.currentRoleTitle && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Current Role / Designation
                          </p>
                          <p className="mt-1 text-sm font-medium text-navy-900">
                            {individualData.currentRoleTitle}
                          </p>
                        </div>
                      )}
                      {individualData.affiliatedOrganisation && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Affiliated Organisation
                          </p>
                          <p className="mt-1 text-sm font-medium text-navy-900">
                            {individualData.affiliatedOrganisation}
                          </p>
                        </div>
                      )}
                      {individualData.specializations.length > 0 && (
                        <div className="sm:col-span-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Specialization
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {individualData.specializations.map((item) => (
                              <Badge key={item} variant="royal">
                                {item}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                      {individualData.coreSkills.length > 0 && (
                        <div className="sm:col-span-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Core Skills
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {individualData.coreSkills.map((skill) => (
                              <Badge key={skill} variant="neutral">
                                {skill}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                      {individualData.subjectsTopics.length > 0 && (
                        <div className="sm:col-span-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Subjects / Topics
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {individualData.subjectsTopics.map((topic) => (
                              <Badge key={topic} variant="outline">
                                {topic}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                      {individualData.languages.length > 0 && (
                        <div className="sm:col-span-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Languages
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {individualData.languages.map((lang) => (
                              <Badge key={lang} variant="neutral">
                                {lang}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Qualifications & Certifications */}
                {(individualData.qualifications.length > 0 ||
                  individualData.legacyEducationSummary ||
                  individualData.certifications.length > 0) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <GraduationCap className="h-5 w-5 text-royal-600" />
                        Qualifications &amp; Certifications
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {individualData.qualifications.length > 0 && (
                        <div className="space-y-2.5">
                          {individualData.qualifications.map((qual, idx) => (
                            <div
                              key={`${qual.qualificationName}-${idx}`}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                            >
                              <p className="font-semibold text-navy-900">
                                {qual.qualificationName}
                              </p>
                              {(qual.universityOrInstitute || qual.completionYear) && (
                                <p className="mt-0.5 text-xs text-slate-600">
                                  {[qual.universityOrInstitute, qual.completionYear]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {individualData.legacyEducationSummary && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Education &amp; Credentials
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm text-navy-900">
                            {individualData.legacyEducationSummary}
                          </p>
                        </div>
                      )}
                      {individualData.certifications.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Certifications
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {individualData.certifications.map((cert) => (
                              <Badge key={cert} variant="gold">
                                {cert}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Professional Experience & Impact Stats */}
                {(individualData.experiences.length > 0 ||
                  individualData.workshopsConducted ||
                  individualData.participantsTrained ||
                  individualData.organizationsServed) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Briefcase className="h-5 w-5 text-royal-600" />
                        Professional Experience &amp; Impact
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {(individualData.workshopsConducted ||
                        individualData.participantsTrained ||
                        individualData.organizationsServed) && (
                        <div className="grid gap-3 sm:grid-cols-3">
                          {individualData.workshopsConducted && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                              <p className="font-serif text-2xl font-bold text-navy-900">
                                {individualData.workshopsConducted}
                              </p>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Workshops Conducted
                              </p>
                            </div>
                          )}
                          {individualData.participantsTrained && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                              <p className="font-serif text-2xl font-bold text-navy-900">
                                {individualData.participantsTrained}
                              </p>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Participants Trained
                              </p>
                            </div>
                          )}
                          {individualData.organizationsServed && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                              <p className="font-serif text-2xl font-bold text-navy-900">
                                {individualData.organizationsServed}
                              </p>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Organizations Served
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {individualData.experiences.length > 0 && (
                        <div className="space-y-3">
                          {individualData.experiences.map((exp, idx) => (
                            <div
                              key={`${exp.organizationName}-${idx}`}
                              className="border-l-2 border-royal-300 pl-4 text-sm"
                            >
                              <p className="font-semibold text-navy-900">
                                {exp.designation} — {exp.organizationName}
                              </p>
                              {(exp.startYear || exp.currentlyWorking || exp.endYear) && (
                                <p className="text-xs text-slate-500">
                                  {exp.startYear || "—"} –{" "}
                                  {exp.currentlyWorking ? "Present" : exp.endYear || "—"}
                                </p>
                              )}
                              {exp.rolesAndResponsibilities && (
                                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                                  {exp.rolesAndResponsibilities}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Services Offered */}
                {individualData.servicesOffered.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Sparkles className="h-5 w-5 text-royal-600" />
                        Services Offered
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      <div className="flex flex-wrap gap-2">
                        {individualData.servicesOffered.map((svc) => (
                          <Badge key={svc} variant="royal">
                            {svc}
                          </Badge>
                        ))}
                      </div>
                      {individualData.servicesOfferedOther && (
                        <p className="text-sm text-slate-700">
                          <span className="font-semibold text-navy-900">Custom Service:</span>{" "}
                          {individualData.servicesOfferedOther}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Achievements, Speaking Engagements & Books */}
                {(individualData.notableAchievements ||
                  individualData.speakingEngagements.length > 0 ||
                  individualData.booksAuthored.length > 0) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Award className="h-5 w-5 text-gold-600" />
                        Achievements, Speaking &amp; Books Authored
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {individualData.notableAchievements && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Notable Achievements &amp; Awards
                          </p>
                          <p className="mt-1 whitespace-pre-line text-justify text-sm leading-relaxed text-slate-700">
                            {individualData.notableAchievements}
                          </p>
                        </div>
                      )}
                      {individualData.speakingEngagements.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Speaking Engagements
                          </p>
                          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-navy-900">
                            {individualData.speakingEngagements.map((sp, idx) => (
                              <li key={`${sp}-${idx}`}>{sp}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {individualData.booksAuthored.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Books Authored
                          </p>
                          {individualData.booksAuthored.map((book, idx) => (
                            <div
                              key={`${book.name}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm"
                            >
                              <span className="font-medium text-navy-900">{book.name}</span>
                              {book.link && (
                                <a
                                  href={book.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                                >
                                  View Book <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Collaboration Availability */}
                {individualData.availableForCollaboration && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <Handshake className="h-5 w-5 text-royal-600" />
                        Available for Collaboration
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-sm">
                      <p className="font-medium text-navy-900">
                        Open to professional collaborations and engagements
                      </p>
                      {individualData.collaborationTypes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {individualData.collaborationTypes.map((cType) => (
                            <Badge key={cType} variant="royal">
                              {cType}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Career Highlights & Projects */}
                {(individualData.careerHighlights || individualData.projects.length > 0) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-serif text-xl">
                        <FolderGit2 className="h-5 w-5 text-royal-600" />
                        Career Highlights &amp; Projects
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {individualData.careerHighlights && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Career Highlights
                          </p>
                          <p className="mt-1 whitespace-pre-line text-justify text-sm leading-relaxed text-slate-700">
                            {individualData.careerHighlights}
                          </p>
                        </div>
                      )}
                      {individualData.projects.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Projects
                          </p>
                          {individualData.projects.map((proj, idx) => (
                            <div
                              key={`${proj.name}-${idx}`}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-semibold text-navy-900">{proj.name}</p>
                                {proj.url && (
                                  <a
                                    href={proj.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                                  >
                                    View Project <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                              {proj.description && (
                                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                  {proj.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </>
            ) : (
              publicFields.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="font-serif text-xl">
                      {category?.singular_name || "Profile"} Specifications
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-5 sm:grid-cols-2">
                    {publicFields.map((item) => {
                      const isArray = Array.isArray(item.value_json);
                      return (
                        <div
                          key={item.id}
                          className={
                            item.field?.field_type === "textarea"
                              ? "sm:col-span-2"
                              : ""
                          }
                        >
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            {item.field?.label}
                          </p>
                          {isArray ? (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {(item.value_json as string[]).map((tag) => (
                                <Badge key={tag} variant="neutral">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-1 whitespace-pre-line text-sm text-navy-900">
                              {item.value_text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )
            )}

            {/* Modular Sections */}
            {sections
              .filter((s) => s.is_visible)
              .map((sec) => (
                <Card key={sec.id}>
                  <CardHeader>
                    <CardTitle className="font-serif text-xl">{sec.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="whitespace-pre-line text-justify text-sm leading-relaxed text-slate-700">
                      {sec.content}
                    </p>
                  </CardContent>
                </Card>
              ))}

            {/* Image Gallery */}
            {gallery.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="font-serif text-xl">Media Gallery</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {gallery.map((img) => (
                    <div
                      key={img.id}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.public_url}
                        alt={img.alt_text || profile.display_name}
                        className="h-36 w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Column: Fact Box, Location & Contact */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Profile Record & Trust</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">BizNexpedia ID</span>
                  <span className="font-mono font-semibold text-navy-900">
                    {profile.biznex_id}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Category</span>
                  <span className="font-medium text-navy-900">
                    {category?.singular_name || "Profile"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Verification</span>
                  <span className="inline-flex items-center gap-1 font-medium text-navy-900">
                    {isVerified ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-gold-600" />
                        Verified
                      </>
                    ) : (
                      "Standard Editorial"
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Plan Tier</span>
                  {isPremiumActive ? (
                    <Badge variant="gold">Premium</Badge>
                  ) : (
                    <Badge variant="neutral">Free / Standard</Badge>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Location & Contact</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                {fullLocation && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
                    <div className="space-y-1">
                      <span>{fullLocation}</span>
                      {googleMapsHref && (
                        <div>
                          <ContactTrackLink
                            profileId={profile.id}
                            isPreview={isPreview}
                            href={googleMapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-royal-600 hover:underline"
                          >
                            View on Google Maps <ExternalLink className="h-3 w-3" />
                          </ContactTrackLink>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {canDisplayPremiumContact && profile.public_email && (
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 shrink-0 text-royal-600" />
                    <ContactTrackLink
                      profileId={profile.id}
                      isPreview={isPreview}
                      href={`mailto:${profile.public_email}`}
                      className="truncate text-royal-600 hover:underline"
                    >
                      {profile.public_email}
                    </ContactTrackLink>
                  </div>
                )}
                {canDisplayPremiumContact && profile.public_phone && (
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 shrink-0 text-royal-600" />
                    <span>
                      {profile.public_phone_country_code} {profile.public_phone}
                    </span>
                  </div>
                )}
                {whatsappHref && (
                  <div className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 shrink-0 text-emerald-600" />
                    <ContactTrackLink
                      profileId={profile.id}
                      isPreview={isPreview}
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      Connect on WhatsApp
                    </ContactTrackLink>
                  </div>
                )}
                {!canDisplayPremiumContact && (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    Direct contact details (phone, WhatsApp, Instagram, website &amp; Google Maps) are shown only on active Premium accounts.
                  </p>
                )}
                {socialEntries.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Official Channels
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {socialEntries.map((s) => (
                        <a
                          key={s.platform}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium capitalize text-navy-800 hover:border-royal-300 hover:text-royal-600"
                        >
                          {s.platform}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {!isPreview && profileReviews && (
          <ProfileReviewsSection
            profileId={profile.id}
            profileSlug={profile.slug}
            profileName={profile.display_name}
            profileCategoryLabel={category?.singular_name || category?.name}
            profileRole={profile.primary_industry_or_role || profile.tagline}
            profileLocation={[profile.city, profile.state, profile.country].filter(Boolean).join(", ")}
            profileOverview={profile.overview || profile.description}
            isAuthenticated={profileReviews.isAuthenticated}
            isOwnProfile={profileReviews.isOwnProfile}
            canSubmitPaidReview={profileReviews.canSubmitPaidReview}
            initialReviews={profileReviews.initialReviews}
            initialMyReview={profileReviews.initialMyReview}
          />
        )}
      </div>
    </div>
  );
}
