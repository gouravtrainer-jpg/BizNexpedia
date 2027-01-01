import Link from "next/link";
import type { ReactNode } from "react";
import {
  Award,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  FolderGit2,
  Globe,
  GraduationCap,
  Handshake,
  History,
  Image as ImageIcon,
  Languages,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  Package,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  Users,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ContactTrackLink } from "@/components/public/contact-track-link";
import { ExpandableBio } from "@/components/public/expandable-bio";
import { ExpandableList } from "@/components/public/expandable-list";
import { GoldSquareAvatar } from "@/components/public/gold-square-avatar";
import { PublicProfileCard } from "@/components/public/profile-card";
import { ProfileCoverBanner } from "@/components/public/profile-cover-banner";
import { ProfileReviewsSection } from "@/components/public/profile-reviews-section";
import { ProfileSectionCard } from "@/components/public/profile-section-card";
import {
  ProfileSectionNav,
  type ProfileNavItem,
} from "@/components/public/profile-section-nav";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import { extractDoctorViewData } from "@/lib/profiles/doctor";
import { extractIndividualViewData } from "@/lib/profiles/individual";
import { extractBrandViewData } from "@/lib/profiles/brand";
import { toPublicBrandRegistration } from "@/lib/profiles/brand-registrations";
import { extractIacViewData } from "@/lib/profiles/iac";
import { extractWkaPublicViewData } from "@/lib/profiles/wka";
import { extractSectionMetadata } from "@/lib/profiles/iac-wka-shared";
import {
  IacPublicSections,
  WkaPublicSections,
} from "@/components/public/iac-wka-public-sections";
import { formatIstDateTime } from "@/lib/india/constants";
import { buildWhatsappHref, sanitizeExternalUrl } from "@/lib/utils";
import type {
  AccountType,
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
  PublicBrandRegistration,
  PublicProfileReview,
  PublicProfileSummary,
} from "@/types/database";

interface PublicProfileViewProps {
  profile: Profile;
  category?: Category | null;
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>;
  sections: ProfileSection[];
  media: ProfileMedia[];
  brandRegistrations?: PublicBrandRegistration[];
  isPreview?: boolean;
  canDisplayPremiumContact?: boolean;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  lastVerifiedDate?: string | null;
  relatedProfiles?: PublicProfileSummary[];
  onContactTrackProfileId?: string;
  profileReviews?: {
    isAuthenticated: boolean;
    isOwnProfile: boolean;
    canSubmitReview: boolean;
    initialReviews: PublicProfileReview[];
    initialMyReview?: PublicProfileReview | null;
  };
}

function splitTextLines(raw: string): string[] {
  return raw
    .split(/\r?\n+/)
    .map((line) => line.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter(Boolean);
}

function getCollaborationIcon(label: string): ReactNode {
  const lower = label.toLowerCase();
  if (lower.includes("podcast") || lower.includes("media") || lower.includes("speak")) {
    return <Mic className="h-4 w-4 text-[#102B59]" />;
  }
  if (lower.includes("lecture") || lower.includes("workshop") || lower.includes("camp")) {
    return <Users className="h-4 w-4 text-[#102B59]" />;
  }
  if (lower.includes("research") || lower.includes("advisory")) {
    return <BookOpen className="h-4 w-4 text-[#102B59]" />;
  }
  if (lower.includes("consult")) {
    return <Briefcase className="h-4 w-4 text-[#102B59]" />;
  }
  return <Handshake className="h-4 w-4 text-[#102B59]" />;
}

function getSpecificationIcon(label?: string): ReactNode {
  const lower = (label ?? "").toLowerCase();
  if (lower.includes("location") || lower.includes("city") || lower.includes("headquarter")) {
    return <MapPin className="h-4 w-4 text-royal-600" />;
  }
  if (lower.includes("team") || lower.includes("student") || lower.includes("member")) {
    return <Users className="h-4 w-4 text-royal-600" />;
  }
  if (lower.includes("program") || lower.includes("course") || lower.includes("campus")) {
    return <GraduationCap className="h-4 w-4 text-royal-600" />;
  }
  if (lower.includes("product") || lower.includes("service") || lower.includes("offering")) {
    return <Package className="h-4 w-4 text-royal-600" />;
  }
  if (lower.includes("award") || lower.includes("accredit") || lower.includes("recognit")) {
    return <Award className="h-4 w-4 text-[#A67C22]" />;
  }
  return <Layers className="h-4 w-4 text-royal-600" />;
}

interface InfoTileProps {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  fullWidth?: boolean;
}

function InfoTile({ icon, label, children, fullWidth = false }: InfoTileProps) {
  return (
    <div
      className={`rounded-xl border border-slate-200/80 bg-[#F5F7FB]/75 p-4 ${
        fullWidth ? "sm:col-span-2" : ""
      }`}
    >
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
        {icon}
        <span>{label}</span>
      </div>
      <div className="mt-1.5 text-sm font-medium text-[#14243A]">{children}</div>
    </div>
  );
}

export function PublicProfileView({
  profile,
  category,
  fieldValues,
  sections,
  media,
  brandRegistrations = [],
  isPreview = false,
  canDisplayPremiumContact = true,
  accountType: _accountType,
  isPremiumActive = false,
  lastVerifiedDate = null,
  relatedProfiles = [],
  profileReviews,
}: PublicProfileViewProps) {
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
  const theme = getCategoryVisualTheme(categorySlug);
  const CategoryIcon = theme.Icon;
  const isPersonProfile =
    categorySlug === "individual" ||
    categorySlug === "doctor" ||
    categorySlug === "iac" ||
    categorySlug === "wka";
  const visibleCustomSections = sections.filter((s) => s.is_visible);

  const publicFields = fieldValues.filter((fv) => {
    if (!fv.field?.is_public) return false;
    if (fv.field?.field_key?.startsWith("guardian_")) return false;
    if (Array.isArray(fv.value_json)) return fv.value_json.length > 0;
    if (fv.value_json && typeof fv.value_json === "object") {
      return Object.values(fv.value_json as Record<string, unknown>).some((v) =>
        Boolean(typeof v === "string" ? v.trim() : v)
      );
    }
    return Boolean(fv.value_text && fv.value_text.trim().length > 0);
  });

  const doctorData =
    categorySlug === "doctor" ? extractDoctorViewData(profile, publicFields) : null;
  const individualData =
    categorySlug === "individual" ? extractIndividualViewData(profile, publicFields) : null;
  const brandData =
    categorySlug === "brand" ? extractBrandViewData(profile, publicFields) : null;
  const iacData =
    categorySlug === "iac"
      ? extractIacViewData(profile, isPreview ? fieldValues : publicFields, {
          includeUnapprovedCustomCategory: isPreview,
        })
      : null;
  const wkaData =
    categorySlug === "wka"
      ? extractWkaPublicViewData(profile, isPreview ? fieldValues : publicFields, {
          includeUnapprovedCustomCategory: isPreview,
        })
      : null;

  const reviewCount = profileReviews?.initialReviews.length ?? 0;
  const reviewAverage =
    reviewCount > 0 && profileReviews
      ? (
          profileReviews.initialReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) /
          reviewCount
        ).toFixed(1)
      : null;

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

  const hasIndividualDetails = Boolean(
    individualData &&
      (individualData.currentRoleTitle ||
        individualData.affiliatedOrganisation ||
        individualData.specializations.length > 0 ||
        individualData.coreSkills.length > 0 ||
        individualData.subjectsTopics.length > 0 ||
        individualData.languages.length > 0)
  );
  const hasIndividualQualifications = Boolean(
    individualData &&
      (individualData.qualifications.length > 0 ||
        individualData.legacyEducationSummary ||
        individualData.certifications.length > 0)
  );
  const hasIndividualExperience = Boolean(
    individualData &&
      (individualData.experiences.length > 0 ||
        individualData.workshopsConducted ||
        individualData.participantsTrained ||
        individualData.organizationsServed)
  );
  const hasIndividualAchievements = Boolean(
    individualData &&
      (individualData.notableAchievements || individualData.speakingEngagements.length > 0)
  );
  const hasIndividualBooks = Boolean(
    individualData && individualData.booksAuthored.length > 0
  );
  const hasIndividualProjects = Boolean(
    individualData && (individualData.careerHighlights || individualData.projects.length > 0)
  );

  const hasBrandStory = Boolean(
    brandData &&
      (brandData.brandCategory ||
        brandData.legalCompanyName ||
        brandData.parentCompany ||
        brandData.ownershipType ||
        brandData.originCity ||
        brandData.originState ||
        brandData.originCountry ||
        brandData.originStory)
  );
  const hasBrandLeadership = Boolean(
    brandData && (brandData.founders.length > 0 || brandData.leadership.length > 0)
  );
  const hasBrandOfferings = Boolean(
    brandData &&
      (brandData.products.length > 0 ||
        brandData.services.length > 0 ||
        brandData.flagshipOfferings ||
        brandData.brandUsp ||
        brandData.targetAudience ||
        brandData.customerSegment ||
        brandData.industrySegment ||
        brandData.marketPresence ||
        brandData.distributionChannels.length > 0 ||
        brandData.operationalLocations.length > 0)
  );
  const visibleRegistrations =
    categorySlug === "brand"
      ? brandRegistrations
          .filter((r) => Boolean(r.registration_number?.trim()))
          .map((r) => toPublicBrandRegistration(r))
      : [];
  const mainRegistrations = visibleRegistrations.filter(
    (r) => r.registration_group === "main"
  );
  const additionalRegistrations = visibleRegistrations.filter(
    (r) => r.registration_group === "additional"
  );

  const hasBrandAuthority = Boolean(
    brandData &&
      (brandData.awards.length > 0 ||
        brandData.certifications.length > 0 ||
        brandData.milestones.length > 0 ||
        brandData.partnerships.length > 0 ||
        brandData.availableForFranchise ||
        brandData.availableForDealership ||
        brandData.csrInitiatives.length > 0 ||
        brandData.officialReferences.length > 0)
  );

  // Dynamically assemble sticky section navigation strictly from actual populated sections
  const navItems: ProfileNavItem[] =
    iacData || wkaData
      ? [{ id: "about", label: "About" }]
      : [
          {
            id: "biography",
            label: isPersonProfile ? "Biography" : "Overview",
          },
        ];

  if (doctorData) {
    navItems.push({ id: "qualifications", label: "Qualifications" });
    if (doctorData.achievements) {
      navItems.push({ id: "achievements", label: "Achievements" });
    }
    if (doctorData.publications.length > 0) {
      navItems.push({
        id: "publications",
        label: "Publications",
        count: doctorData.publications.length,
      });
    }
    navItems.push({ id: "collaboration", label: "Collaboration" });
  } else if (individualData) {
    if (hasIndividualDetails) navItems.push({ id: "professional-details", label: "Specialties" });
    if (hasIndividualQualifications) navItems.push({ id: "qualifications", label: "Qualifications" });
    if (hasIndividualExperience) navItems.push({ id: "experience", label: "Experience" });
    if (individualData.servicesOffered.length > 0) {
      navItems.push({ id: "services", label: "Services" });
    }
    if (hasIndividualAchievements) navItems.push({ id: "achievements", label: "Achievements" });
    if (hasIndividualBooks) {
      navItems.push({
        id: "publications",
        label: "Publications",
        count: individualData.booksAuthored.length,
      });
    }
    if (individualData.availableForCollaboration) {
      navItems.push({ id: "collaboration", label: "Collaboration" });
    }
    if (hasIndividualProjects) navItems.push({ id: "projects", label: "Projects" });
  } else if (categorySlug === "brand" && brandData) {
    if (hasBrandStory) navItems.push({ id: "brand-story", label: "Brand Story" });
    if (hasBrandLeadership) navItems.push({ id: "leadership", label: "Leadership" });
    if (hasBrandOfferings) navItems.push({ id: "offerings", label: "Products & Services" });
    if (hasBrandAuthority) navItems.push({ id: "achievements", label: "Achievements" });
    if (visibleRegistrations.length > 0) {
      navItems.push({
        id: "registrations",
        label: "Registrations",
        count: visibleRegistrations.length,
      });
    }
  } else if (iacData) {
    if (iacData.professionalJourney) {
      navItems.push({ id: "professional-journey", label: "Journey" });
    }
    if (iacData.featuredWork.length > 0) {
      navItems.push({
        id: "featured-work",
        label: "Featured Work",
        count: iacData.featuredWork.length,
      });
    }
    if (iacData.achievements.length > 0) {
      navItems.push({
        id: "achievements",
        label: "Achievements",
        count: iacData.achievements.length,
      });
    }
    if (iacData.mediaPublications.length > 0) {
      navItems.push({
        id: "media-publications",
        label: "Media",
        count: iacData.mediaPublications.length,
      });
    }
    if (Object.values(iacData.professionalLinks).some(Boolean)) {
      navItems.push({ id: "professional-links", label: "Links" });
    }
  } else if (wkaData) {
    if (wkaData.talentJourney) {
      navItems.push({ id: "talent-journey", label: "Talent Journey" });
    }
    if (wkaData.areaOfExcellence) {
      navItems.push({ id: "area-of-excellence", label: "Excellence" });
    }
    if (wkaData.achievements.length > 0) {
      navItems.push({
        id: "achievements",
        label: "Achievements",
        count: wkaData.achievements.length,
      });
    }
    if (wkaData.talentShowcase.length > 0) {
      navItems.push({
        id: "talent-showcase",
        label: "Showcase",
        count: wkaData.talentShowcase.length,
      });
    }
    if (wkaData.mediaPublications.length > 0) {
      navItems.push({
        id: "media-publications",
        label: "Media",
        count: wkaData.mediaPublications.length,
      });
    }
  } else if (publicFields.length > 0) {
    navItems.push({
      id: "specifications",
      label:
        categorySlug === "institution"
          ? "Programs & Details"
          : categorySlug === "organisation"
          ? "Organisation Info"
          : "Details",
    });
  }

  for (const sec of visibleCustomSections) {
    navItems.push({
      id: `section-${sec.id}`,
      label: sec.title.length > 22 ? `${sec.title.slice(0, 20)}...` : sec.title,
    });
  }

  if (gallery.length > 0) {
    navItems.push({ id: "gallery", label: "Gallery", count: gallery.length });
  }
  if (!isPreview && profileReviews) {
    navItems.push({ id: "reviews", label: "Reviews", count: reviewCount });
  }
  navItems.push({ id: "contact", label: "Contact" });

  const biographyHeading =
    categorySlug === "doctor"
      ? "Professional Biography"
      : categorySlug === "individual"
      ? "Biography & Overview"
      : categorySlug === "institution"
      ? "Institutional Overview"
      : categorySlug === "organisation"
      ? "Mission & Overview"
      : "Overview";

  return (
    <div className="bg-[#F5F7FB] pb-16">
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

      {/* Full-Width Dark Navy (#102B59) / Uploaded Cover Banner with 4-Sided Gold Border */}
      <div
        data-cover-border="gold-all-sides"
        className="relative z-0 h-[200px] w-full overflow-hidden border-[3px] border-[#D4AF37] sm:h-[272px] lg:h-[288px]"
      >
        <ProfileCoverBanner
          coverUrl={profile.cover_url}
          displayName={profile.display_name}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] ring-1 ring-inset ring-[#F2D98B]/55"
        />
      </div>

      {/* Overlapping Premium Identity Header */}
      <div className="relative z-10 mx-auto -mt-14 max-w-6xl px-4 sm:-mt-16 sm:px-6 lg:px-8">
        <div
          data-identity-border="gold-all-sides"
          className="rounded-2xl p-[2px] shadow-[0_14px_38px_rgba(10,27,54,0.12)]"
          style={{
            backgroundImage:
              "linear-gradient(135deg, #F2D98B 0%, #D4AF37 50%, #A67C22 100%)",
          }}
        >
          <div className="relative overflow-hidden rounded-[14px] bg-white p-5 sm:p-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                <GoldSquareAvatar
                  src={profile.logo_url}
                  name={profile.display_name}
                  isPerson={isPersonProfile}
                  variant="detail"
                />

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className={`gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${theme.pillClasses}`}
                    >
                      <CategoryIcon className="h-3.5 w-3.5" />
                      {category?.singular_name || "Profile"}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-[11px] text-[#14243A]">
                      ID: {profile.biznex_id}
                    </Badge>
                    {isVerified && (
                      <Badge variant="gold" className="gap-1">
                        <BadgeCheck className="h-3.5 w-3.5 text-[#A67C22]" />
                        Verified Profile
                      </Badge>
                    )}
                    {isPremiumActive ? (
                      <Badge
                        variant="outline"
                        className="gap-1 border-[#D4AF37]/60 bg-[#F2D98B]/25 text-[#6D4C1B]"
                      >
                        <Sparkles className="h-3 w-3 text-[#A67C22]" />
                        Premium Member
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Free Member</Badge>
                    )}
                    {profile.publication_status === "published" && (
                      <Badge variant="success">Published Entry</Badge>
                    )}
                  </div>

                  <h1 className="mt-2.5 font-serif text-2xl font-bold leading-tight text-[#14243A] sm:text-4xl">
                    {profile.display_name}
                  </h1>

                  {(iacData?.popularName || wkaData?.popularName) && (
                    <p className="mt-1 text-xs font-medium text-[#667085] sm:text-sm">
                      Known as{" "}
                      <span className="font-semibold text-[#14243A]">
                        {iacData?.popularName || wkaData?.popularName}
                      </span>
                    </p>
                  )}

                  {(iacData
                    ? iacData.professionalCategoryDisplay
                    : wkaData
                    ? wkaData.talentCategoryDisplay
                    : profile.primary_industry_or_role) && (
                    <p className="mt-1.5 text-sm font-semibold text-royal-700 sm:text-base">
                      {iacData
                        ? iacData.professionalCategoryDisplay
                        : wkaData
                        ? wkaData.talentCategoryDisplay
                        : profile.primary_industry_or_role}
                    </p>
                  )}

                  {(profile.tagline || profile.overview) && (
                    <p className="mt-1.5 line-clamp-2 max-w-2xl text-sm leading-relaxed text-[#667085] sm:text-[15px]">
                      {profile.tagline || profile.overview}
                    </p>
                  )}

                  <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#667085]">
                    {wkaData?.birthYear && (
                      <Badge variant="gold" className="gap-1">
                        <Calendar className="h-3 w-3" />
                        Born {wkaData.birthYear}
                      </Badge>
                    )}
                    {(profile.city || profile.state) && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#14243A]">
                        <MapPin className="h-3.5 w-3.5 text-[#102B59]" />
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
                      <span className="inline-flex items-center gap-1 font-medium text-[#14243A]">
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
                      <span className="inline-flex items-center gap-1 font-medium text-[#14243A]">
                        <Briefcase className="h-3.5 w-3.5 text-royal-600" />
                        {individualData.experienceYears}+ years experience
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0 lg:flex-col lg:items-end">
                <div className="flex flex-wrap items-center gap-2.5">
                  {safeWebsite && (
                    <ContactTrackLink
                      profileId={profile.id}
                      isPreview={isPreview}
                      href={safeWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#102B59] px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-royal-700"
                    >
                      <Globe className="h-4 w-4" />
                      {categorySlug === "individual"
                        ? "Website / Portfolio"
                        : "Official Website"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </ContactTrackLink>
                  )}
                  {!isPreview && profileReviews && (
                    <a
                      href="#reviews"
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-[#F5F7FB] px-4 text-sm font-semibold text-[#14243A] transition hover:border-[#D4AF37] hover:bg-amber-50/70"
                    >
                      <Star className="h-4 w-4 fill-[#D4AF37] text-[#A67C22]" />
                      {reviewAverage ? (
                        <span>
                          {reviewAverage} ({reviewCount}{" "}
                          {reviewCount === 1 ? "Review" : "Reviews"})
                        </span>
                      ) : (
                        <span>Reviews ({reviewCount})</span>
                      )}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Section Navigation Bar */}
      <ProfileSectionNav items={navItems} isPreview={isPreview} />

      {/* Main Responsive Two-Column Content Grid */}
      <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Primary Profile Content Sections */}
          <div className="space-y-6 lg:col-span-8">
            {/* IAC Dedicated Encyclopedia Sections (Order 5 -> 10) */}
            {iacData ? (
              <IacPublicSections data={iacData} />
            ) : wkaData ? (
              <WkaPublicSections data={wkaData} />
            ) : (
              /* Section A: Overview / Professional Biography */
              <ProfileSectionCard
                id="biography"
                title={biographyHeading}
                subtitle={
                  profile.primary_industry_or_role ||
                  category?.singular_name ||
                  "Verified Directory Entry"
                }
                icon={<FileText className="h-4.5 w-4.5" />}
              >
                <ExpandableBio
                  leadText={profile.overview || "No overview provided yet."}
                  secondaryText={profile.description}
                />
              </ProfileSectionCard>
            )}

            {/* Doctor Sections (Strict DOC category only) */}
            {doctorData && (
              <>
                <ProfileSectionCard
                  id="qualifications"
                  title="Clinical Qualifications & Practice"
                  subtitle="Medical credentials, practice location & consultation scope"
                  icon={<Stethoscope className="h-4.5 w-4.5" />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {doctorData.medicalQualification && (
                      <InfoTile
                        icon={<GraduationCap className="h-3.5 w-3.5 text-royal-600" />}
                        label="Medical Qualification"
                      >
                        {doctorData.medicalQualification}
                      </InfoTile>
                    )}
                    {doctorData.specialization && (
                      <InfoTile
                        icon={<Stethoscope className="h-3.5 w-3.5 text-royal-600" />}
                        label="Specialization"
                      >
                        {doctorData.specialization}
                      </InfoTile>
                    )}
                    {doctorData.experienceYears && (
                      <InfoTile
                        icon={<Clock className="h-3.5 w-3.5 text-royal-600" />}
                        label="Experience"
                      >
                        {doctorData.experienceYears} years
                      </InfoTile>
                    )}
                    {doctorData.consultationMode && (
                      <InfoTile
                        icon={<Video className="h-3.5 w-3.5 text-royal-600" />}
                        label="Consultation Mode"
                      >
                        <Badge variant="royal">{doctorData.consultationMode}</Badge>
                      </InfoTile>
                    )}
                    {doctorData.hospitalClinicName && (
                      <InfoTile
                        icon={<Building2 className="h-3.5 w-3.5 text-royal-600" />}
                        label="Hospital / Clinic"
                      >
                        {doctorData.hospitalClinicName}
                      </InfoTile>
                    )}
                    {doctorData.currentDesignation && (
                      <InfoTile
                        icon={<Briefcase className="h-3.5 w-3.5 text-royal-600" />}
                        label="Designation"
                      >
                        {doctorData.currentDesignation}
                      </InfoTile>
                    )}
                    {(doctorData.practiceAddress || doctorData.practiceCity) && (
                      <InfoTile
                        fullWidth
                        icon={<MapPin className="h-3.5 w-3.5 text-royal-600" />}
                        label="Practice Location"
                      >
                        {[
                          doctorData.practiceAddress,
                          doctorData.practiceCity,
                          profile.state,
                          profile.country,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </InfoTile>
                    )}
                    {doctorData.languages.length > 0 && (
                      <InfoTile
                        fullWidth
                        icon={<Languages className="h-3.5 w-3.5 text-royal-600" />}
                        label="Languages Spoken"
                      >
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {doctorData.languages.map((lang) => (
                            <Badge key={lang} variant="neutral">
                              {lang}
                            </Badge>
                          ))}
                        </div>
                      </InfoTile>
                    )}
                  </div>
                </ProfileSectionCard>

                {doctorData.achievements && (
                  <ProfileSectionCard
                    id="achievements"
                    title="Achievements & Contributions"
                    subtitle="Recognitions, clinical milestones & community service"
                    iconTone="gold"
                    icon={<Award className="h-4.5 w-4.5" />}
                  >
                    {(() => {
                      const lines = splitTextLines(doctorData.achievements);
                      if (lines.length <= 1) {
                        return (
                          <div className="rounded-xl border border-[#D4AF37]/30 bg-amber-50/40 p-4 text-sm leading-relaxed text-[#14243A]">
                            {doctorData.achievements}
                          </div>
                        );
                      }
                      return (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {lines.map((line, idx) => (
                            <div
                              key={`${line.slice(0, 24)}-${idx}`}
                              className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/70 p-3.5"
                            >
                              <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F2D98B]/40 text-[#845E18]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </div>
                              <p className="text-sm leading-relaxed text-[#14243A]">{line}</p>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </ProfileSectionCard>
                )}

                {doctorData.publications.length > 0 && (
                  <ProfileSectionCard
                    id="publications"
                    title="Books & Publications"
                    subtitle="Authored research papers, articles & medical books"
                    icon={<BookOpen className="h-4.5 w-4.5" />}
                    rightSlot={
                      <Badge variant="outline" className="bg-white">
                        {doctorData.publications.length}{" "}
                        {doctorData.publications.length === 1 ? "Entry" : "Entries"}
                      </Badge>
                    }
                  >
                    <ExpandableList initialCount={4} itemLabel="Publications">
                      {doctorData.publications.map((pub, idx) => (
                        <div
                          key={`${pub.name}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/75 px-4 py-3.5 transition-colors hover:border-[#D4AF37]/60 hover:bg-white"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#102B59]/10 text-[#102B59]">
                              <BookOpen className="h-4 w-4" />
                            </span>
                            <span className="text-sm font-semibold text-[#14243A]">
                              {pub.name}
                            </span>
                          </div>
                          {pub.link && (
                            <a
                              href={pub.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-royal-200 bg-white px-3 py-1.5 text-xs font-semibold text-royal-700 transition-colors hover:bg-royal-50"
                            >
                              View Publication <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </ExpandableList>
                  </ProfileSectionCard>
                )}

                <ProfileSectionCard
                  id="collaboration"
                  title="Collaboration Availability"
                  subtitle="Speaking, advisory & clinical knowledge partnerships"
                  iconTone={doctorData.availableForCollaboration ? "emerald" : "navy"}
                  icon={<Handshake className="h-4.5 w-4.5" />}
                >
                  <div className="space-y-4">
                    <div
                      className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${
                        doctorData.availableForCollaboration
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                          : "border-slate-200 bg-[#F5F7FB] text-[#667085]"
                      }`}
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          doctorData.availableForCollaboration
                            ? "bg-emerald-500"
                            : "bg-slate-400"
                        }`}
                      />
                      <span>
                        {doctorData.availableForCollaboration
                          ? "Available for professional medical collaborations"
                          : "Currently not accepting new collaboration requests"}
                      </span>
                    </div>

                    {doctorData.availableForCollaboration &&
                      doctorData.collaborationTypes.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {doctorData.collaborationTypes.map((cType) => (
                            <div
                              key={cType}
                              className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-4 py-3"
                            >
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs ring-1 ring-slate-200/70">
                                {getCollaborationIcon(cType)}
                              </div>
                              <span className="text-sm font-semibold text-[#14243A]">
                                {cType}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                </ProfileSectionCard>
              </>
            )}

            {/* Individual Sections (IND only) */}
            {individualData && (
              <>
                {hasIndividualDetails && (
                  <ProfileSectionCard
                    id="professional-details"
                    title="Professional Details & Specialization"
                    subtitle="Areas of expertise, core skills & languages"
                    icon={<Briefcase className="h-4.5 w-4.5" />}
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      {individualData.currentRoleTitle && (
                        <InfoTile
                          icon={<Briefcase className="h-3.5 w-3.5 text-royal-600" />}
                          label="Current Role / Designation"
                        >
                          {individualData.currentRoleTitle}
                        </InfoTile>
                      )}
                      {individualData.affiliatedOrganisation && (
                        <InfoTile
                          icon={<Building2 className="h-3.5 w-3.5 text-royal-600" />}
                          label="Affiliated Organisation"
                        >
                          {individualData.affiliatedOrganisation}
                        </InfoTile>
                      )}
                      {individualData.specializations.length > 0 && (
                        <InfoTile
                          fullWidth
                          icon={<Sparkles className="h-3.5 w-3.5 text-royal-600" />}
                          label="Specialization"
                        >
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {individualData.specializations.map((item) => (
                              <Badge key={item} variant="royal">
                                {item}
                              </Badge>
                            ))}
                          </div>
                        </InfoTile>
                      )}
                      {individualData.coreSkills.length > 0 && (
                        <InfoTile
                          fullWidth
                          icon={<Layers className="h-3.5 w-3.5 text-royal-600" />}
                          label="Core Skills"
                        >
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {individualData.coreSkills.map((skill) => (
                              <Badge key={skill} variant="neutral">
                                {skill}
                              </Badge>
                            ))}
                          </div>
                        </InfoTile>
                      )}
                      {individualData.subjectsTopics.length > 0 && (
                        <InfoTile
                          fullWidth
                          icon={<BookOpen className="h-3.5 w-3.5 text-royal-600" />}
                          label="Subjects / Topics"
                        >
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {individualData.subjectsTopics.map((topic) => (
                              <Badge key={topic} variant="outline" className="bg-white">
                                {topic}
                              </Badge>
                            ))}
                          </div>
                        </InfoTile>
                      )}
                      {individualData.languages.length > 0 && (
                        <InfoTile
                          fullWidth
                          icon={<Languages className="h-3.5 w-3.5 text-royal-600" />}
                          label="Languages"
                        >
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {individualData.languages.map((lang) => (
                              <Badge key={lang} variant="neutral">
                                {lang}
                              </Badge>
                            ))}
                          </div>
                        </InfoTile>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasIndividualQualifications && (
                  <ProfileSectionCard
                    id="qualifications"
                    title="Qualifications & Certifications"
                    subtitle="Academic education, degrees & verified credentials"
                    icon={<GraduationCap className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-4">
                      {individualData.qualifications.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {individualData.qualifications.map((qual, idx) => (
                            <div
                              key={`${qual.qualificationName}-${idx}`}
                              className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-4"
                            >
                              <p className="text-sm font-semibold text-[#14243A]">
                                {qual.qualificationName}
                              </p>
                              {(qual.universityOrInstitute || qual.completionYear) && (
                                <p className="mt-1 text-xs text-[#667085]">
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
                        <InfoTile
                          fullWidth
                          icon={<GraduationCap className="h-3.5 w-3.5 text-royal-600" />}
                          label="Education & Credentials"
                        >
                          <p className="whitespace-pre-line font-normal leading-relaxed">
                            {individualData.legacyEducationSummary}
                          </p>
                        </InfoTile>
                      )}
                      {individualData.certifications.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Certifications
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {individualData.certifications.map((cert) => (
                              <Badge key={cert} variant="gold">
                                {cert}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasIndividualExperience && (
                  <ProfileSectionCard
                    id="experience"
                    title="Professional Experience & Impact"
                    subtitle="Career history, workshops delivered & institutional reach"
                    icon={<Briefcase className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-5">
                      {(individualData.workshopsConducted ||
                        individualData.participantsTrained ||
                        individualData.organizationsServed) && (
                        <div className="grid gap-3 sm:grid-cols-3">
                          {individualData.workshopsConducted && (
                            <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-4 text-center">
                              <p className="font-serif text-2xl font-bold text-[#102B59]">
                                {individualData.workshopsConducted}
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                                Workshops Conducted
                              </p>
                            </div>
                          )}
                          {individualData.participantsTrained && (
                            <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-4 text-center">
                              <p className="font-serif text-2xl font-bold text-[#102B59]">
                                {individualData.participantsTrained}
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                                Participants Trained
                              </p>
                            </div>
                          )}
                          {individualData.organizationsServed && (
                            <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-4 text-center">
                              <p className="font-serif text-2xl font-bold text-[#102B59]">
                                {individualData.organizationsServed}
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                                Organizations Served
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {individualData.experiences.length > 0 && (
                        <div className="space-y-4">
                          {individualData.experiences.map((exp, idx) => (
                            <div
                              key={`${exp.organizationName}-${idx}`}
                              className="relative border-l-2 border-[#D4AF37] pl-4 text-sm"
                            >
                              <span
                                aria-hidden="true"
                                className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-[#102B59]"
                              />
                              <p className="font-semibold text-[#14243A]">
                                {exp.designation} — {exp.organizationName}
                              </p>
                              {(exp.startYear || exp.currentlyWorking || exp.endYear) && (
                                <p className="mt-0.5 text-xs font-medium text-[#667085]">
                                  {exp.startYear || "—"} –{" "}
                                  {exp.currentlyWorking ? "Present" : exp.endYear || "—"}
                                </p>
                              )}
                              {exp.rolesAndResponsibilities && (
                                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                                  {exp.rolesAndResponsibilities}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {individualData.servicesOffered.length > 0 && (
                  <ProfileSectionCard
                    id="services"
                    title="Services Offered"
                    subtitle="Training, consulting & advisory engagements"
                    icon={<Sparkles className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-3">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {individualData.servicesOffered.map((svc) => (
                          <div
                            key={svc}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-4 py-3 text-sm font-medium text-[#14243A]"
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-royal-600" />
                            <span>{svc}</span>
                          </div>
                        ))}
                      </div>
                      {individualData.servicesOfferedOther && (
                        <p className="rounded-xl border border-slate-200 bg-[#F5F7FB] px-4 py-3 text-sm text-[#14243A]">
                          <span className="font-semibold">Custom Service:</span>{" "}
                          {individualData.servicesOfferedOther}
                        </p>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasIndividualAchievements && (
                  <ProfileSectionCard
                    id="achievements"
                    title="Achievements & Speaking Engagements"
                    subtitle="Awards, recognition & keynotes"
                    iconTone="gold"
                    icon={<Award className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-5">
                      {individualData.notableAchievements && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Notable Achievements &amp; Awards
                          </p>
                          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
                            {individualData.notableAchievements}
                          </p>
                        </div>
                      )}
                      {individualData.speakingEngagements.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Speaking Engagements
                          </p>
                          <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                            {individualData.speakingEngagements.map((sp, idx) => (
                              <div
                                key={`${sp}-${idx}`}
                                className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-3.5 text-sm text-[#14243A]"
                              >
                                <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#102B59]" />
                                <span>{sp}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasIndividualBooks && (
                  <ProfileSectionCard
                    id="publications"
                    title="Books Authored & Publications"
                    subtitle="Published works & literary contributions"
                    icon={<BookOpen className="h-4.5 w-4.5" />}
                    rightSlot={
                      <Badge variant="outline" className="bg-white">
                        {individualData.booksAuthored.length}
                      </Badge>
                    }
                  >
                    <ExpandableList initialCount={4} itemLabel="Books">
                      {individualData.booksAuthored.map((book, idx) => (
                        <div
                          key={`${book.name}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/75 px-4 py-3.5 transition-colors hover:border-[#D4AF37]/60 hover:bg-white"
                        >
                          <span className="text-sm font-semibold text-[#14243A]">
                            {book.name}
                          </span>
                          {book.link && (
                            <a
                              href={book.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-royal-200 bg-white px-3 py-1.5 text-xs font-semibold text-royal-700 hover:bg-royal-50"
                            >
                              View Book <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </ExpandableList>
                  </ProfileSectionCard>
                )}

                {individualData.availableForCollaboration && (
                  <ProfileSectionCard
                    id="collaboration"
                    title="Available for Collaboration"
                    subtitle="Open for podcasts, guest lectures, advisory & partnerships"
                    iconTone="emerald"
                    icon={<Handshake className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm font-semibold text-emerald-900">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>Open to professional collaborations and engagements</span>
                      </div>
                      {individualData.collaborationTypes.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {individualData.collaborationTypes.map((cType) => (
                            <div
                              key={cType}
                              className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-4 py-3"
                            >
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs ring-1 ring-slate-200/70">
                                {getCollaborationIcon(cType)}
                              </div>
                              <span className="text-sm font-semibold text-[#14243A]">
                                {cType}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasIndividualProjects && (
                  <ProfileSectionCard
                    id="projects"
                    title="Career Highlights & Projects"
                    subtitle="Featured initiatives, portfolios & deliverables"
                    icon={<FolderGit2 className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-5">
                      {individualData.careerHighlights && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Career Highlights
                          </p>
                          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
                            {individualData.careerHighlights}
                          </p>
                        </div>
                      )}
                      {individualData.projects.length > 0 && (
                        <ExpandableList initialCount={4} itemLabel="Projects">
                          {individualData.projects.map((proj, idx) => (
                            <div
                              key={`${proj.name}-${idx}`}
                              className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/75 p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-semibold text-[#14243A]">{proj.name}</p>
                                {proj.url && (
                                  <a
                                    href={proj.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-royal-200 bg-white px-2.5 py-1 text-xs font-semibold text-royal-700 hover:bg-royal-50"
                                  >
                                    View Project <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                              {proj.description && (
                                <p className="mt-1.5 text-xs leading-relaxed text-[#667085]">
                                  {proj.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </ExpandableList>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}
              </>
            )}

            {/* Brand Sections (BRD only) */}
            {categorySlug === "brand" && brandData && (
              <>
                {hasBrandStory && (
                  <ProfileSectionCard
                    id="brand-story"
                    title="Brand Identity & Story"
                    subtitle="Corporate entity, origin & brand heritage"
                    icon={<Building2 className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        {brandData.brandCategory && (
                          <InfoTile
                            icon={<Compass className="h-3.5 w-3.5 text-royal-600" />}
                            label="Industry / Brand Category"
                          >
                            {brandData.brandCategory}
                          </InfoTile>
                        )}
                        {brandData.legalCompanyName && (
                          <InfoTile
                            icon={<Building2 className="h-3.5 w-3.5 text-royal-600" />}
                            label="Legal Company Name"
                          >
                            {brandData.legalCompanyName}
                          </InfoTile>
                        )}
                        {brandData.parentCompany && (
                          <InfoTile
                            icon={<Layers className="h-3.5 w-3.5 text-royal-600" />}
                            label="Parent Company"
                          >
                            {brandData.parentCompany}
                          </InfoTile>
                        )}
                        {brandData.ownershipType && (
                          <InfoTile
                            icon={<ShieldCheck className="h-3.5 w-3.5 text-royal-600" />}
                            label="Ownership Type"
                          >
                            {brandData.ownershipType}
                          </InfoTile>
                        )}
                        {(brandData.originCity ||
                          brandData.originState ||
                          brandData.originCountry) && (
                          <InfoTile
                            fullWidth
                            icon={<MapPin className="h-3.5 w-3.5 text-royal-600" />}
                            label="Brand Origin"
                          >
                            {[
                              brandData.originCity,
                              brandData.originState,
                              brandData.originCountry,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </InfoTile>
                        )}
                      </div>

                      {brandData.originStory && (
                        <div className="border-t border-slate-100 pt-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Brand History &amp; Origin Story
                          </p>
                          <ExpandableBio leadText={brandData.originStory} />
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasBrandLeadership && (
                  <ProfileSectionCard
                    id="leadership"
                    title="Founders & Leadership"
                    subtitle="Founding team & key executive leadership"
                    icon={<Users className="h-4.5 w-4.5" />}
                  >
                    <div className="grid gap-5 sm:grid-cols-2">
                      {brandData.founders.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Founders / Co-Founders
                          </p>
                          <div className="space-y-2">
                            {brandData.founders.map((f, idx) => (
                              <div
                                key={`${f.name}-${idx}`}
                                className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-3.5 py-2.5"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#102B59] text-xs font-bold text-[#F2D98B]">
                                  {f.name.slice(0, 2).toUpperCase()}
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-[#14243A]">{f.name}</p>
                                  {f.role && <p className="text-xs text-[#667085]">{f.role}</p>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {brandData.leadership.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Executive Leadership
                          </p>
                          <div className="space-y-2">
                            {brandData.leadership.map((leader, idx) => (
                              <div
                                key={`${leader.name}-${idx}`}
                                className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-3.5 py-2.5"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#102B59]/10 text-xs font-bold text-[#102B59]">
                                  {leader.name.slice(0, 2).toUpperCase()}
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-[#14243A]">
                                    {leader.name}
                                  </p>
                                  {leader.role && (
                                    <p className="text-xs text-[#667085]">{leader.role}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasBrandOfferings && (
                  <ProfileSectionCard
                    id="offerings"
                    title="Products, Services & Market Presence"
                    subtitle="Offerings, value proposition & distribution footprint"
                    icon={<Package className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-5">
                      {brandData.brandUsp && (
                        <div className="rounded-xl border border-[#D4AF37]/40 bg-[#F2D98B]/15 p-4">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#845E18]">
                            Brand USP
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
                            {brandData.brandUsp}
                          </p>
                        </div>
                      )}

                      {brandData.products.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Products
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {brandData.products.map((prod, idx) => (
                              <div
                                key={`${prod.name}-${idx}`}
                                className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-3.5 text-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-semibold text-[#14243A]">{prod.name}</p>
                                  {prod.category && (
                                    <Badge variant="outline" className="bg-white text-[11px]">
                                      {prod.category}
                                    </Badge>
                                  )}
                                </div>
                                {prod.description && (
                                  <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                                    {prod.description}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {brandData.services.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Services
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {brandData.services.map((srv, idx) => (
                              <div
                                key={`${srv.name}-${idx}`}
                                className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-3.5 text-sm"
                              >
                                <p className="font-semibold text-[#14243A]">{srv.name}</p>
                                {srv.description && (
                                  <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                                    {srv.description}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {brandData.flagshipOfferings && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Flagship Offerings
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm text-[#14243A]">
                            {brandData.flagshipOfferings}
                          </p>
                        </div>
                      )}

                      {(brandData.targetAudience ||
                        brandData.customerSegment ||
                        brandData.industrySegment ||
                        brandData.marketPresence) && (
                        <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                          {brandData.marketPresence && (
                            <InfoTile
                              icon={<Globe className="h-3.5 w-3.5 text-royal-600" />}
                              label="Market Presence"
                            >
                              {brandData.marketPresence}
                            </InfoTile>
                          )}
                          {brandData.industrySegment && (
                            <InfoTile
                              icon={<Layers className="h-3.5 w-3.5 text-royal-600" />}
                              label="Industry Segment"
                            >
                              {brandData.industrySegment}
                            </InfoTile>
                          )}
                          {brandData.customerSegment && (
                            <InfoTile
                              icon={<Users className="h-3.5 w-3.5 text-royal-600" />}
                              label="Customer Segment"
                            >
                              {brandData.customerSegment}
                            </InfoTile>
                          )}
                          {brandData.targetAudience && (
                            <InfoTile
                              icon={<Compass className="h-3.5 w-3.5 text-royal-600" />}
                              label="Target Audience"
                            >
                              {brandData.targetAudience}
                            </InfoTile>
                          )}
                        </div>
                      )}

                      {brandData.distributionChannels.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Availability &amp; Distribution Channels
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {brandData.distributionChannels.map((ch) => (
                              <Badge key={ch} variant="neutral">
                                {ch}
                              </Badge>
                            ))}
                            {brandData.distributionChannelsOther && (
                              <Badge variant="outline">
                                {brandData.distributionChannelsOther}
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}

                      {brandData.operationalLocations.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Operational Regions &amp; Locations
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {brandData.operationalLocations.map((loc, idx) => (
                              <Badge key={`${loc.city}-${loc.state}-${idx}`} variant="outline">
                                {[loc.city, loc.state, loc.country]
                                  .filter(Boolean)
                                  .join(", ")}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {hasBrandAuthority && (
                  <ProfileSectionCard
                    id="achievements"
                    title="Authority, Milestones & Brand Network"
                    subtitle="Awards, certifications, partnerships & CSR initiatives"
                    iconTone="gold"
                    icon={<Award className="h-4.5 w-4.5" />}
                  >
                    <div className="space-y-5">
                      {brandData.awards.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Awards &amp; Recognition
                          </p>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {brandData.awards.map((aw, idx) => (
                              <div
                                key={`${aw.name}-${idx}`}
                                className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-3.5 py-2.5 text-sm"
                              >
                                <p className="font-semibold text-[#14243A]">
                                  {aw.name} {aw.year ? `(${aw.year})` : ""}
                                </p>
                                {aw.organization && (
                                  <p className="text-xs text-[#667085]">{aw.organization}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {brandData.certifications.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Certifications
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {brandData.certifications.map((cert, idx) => (
                              <Badge key={`${cert.name}-${idx}`} variant="gold">
                                {cert.name}
                                {cert.authority ? ` · ${cert.authority}` : ""}
                                {cert.year ? ` (${cert.year})` : ""}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {brandData.milestones.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            <History className="h-3.5 w-3.5" /> Brand Milestones
                          </p>
                          <div className="space-y-3">
                            {brandData.milestones.map((ms, idx) => (
                              <div
                                key={`${ms.title}-${idx}`}
                                className="relative border-l-2 border-[#D4AF37] pl-4 text-sm"
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-[#102B59]"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-semibold text-[#14243A]">{ms.title}</p>
                                  {ms.year && <Badge variant="outline">{ms.year}</Badge>}
                                </div>
                                {ms.description && (
                                  <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                                    {ms.description}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {brandData.partnerships.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            <Handshake className="h-3.5 w-3.5" /> Strategic Partnerships
                          </p>
                          <div className="space-y-2">
                            {brandData.partnerships.map((pt, idx) => {
                              const safePartnerUrl = sanitizeExternalUrl(pt.website);
                              return (
                                <div
                                  key={`${pt.name}-${idx}`}
                                  className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-4 py-3 text-sm"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-semibold text-[#14243A]">{pt.name}</p>
                                    {safePartnerUrl && (
                                      <a
                                        href={safePartnerUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                                      >
                                        Partner Link <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                  </div>
                                  {pt.description && (
                                    <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                                      {pt.description}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(brandData.availableForFranchise || brandData.availableForDealership) && (
                        <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-4 text-sm">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Partner &amp; Expansion Availability
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {brandData.availableForFranchise && (
                              <Badge variant="royal">Franchise Available</Badge>
                            )}
                            {brandData.availableForDealership && (
                              <Badge variant="royal">Dealership / Distributorship Available</Badge>
                            )}
                          </div>
                          {(() => {
                            const safeInquiry = sanitizeExternalUrl(brandData.franchiseInquiryLink);
                            if (!safeInquiry) return null;
                            return (
                              <a
                                href={safeInquiry}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                              >
                                Partner Inquiry Page <ExternalLink className="h-3 w-3" />
                              </a>
                            );
                          })()}
                        </div>
                      )}

                      {brandData.csrInitiatives.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            CSR &amp; Sustainability Initiatives
                          </p>
                          <div className="space-y-2">
                            {brandData.csrInitiatives.map((csr, idx) => {
                              const safeCsrLink = sanitizeExternalUrl(csr.link);
                              return (
                                <div
                                  key={`${csr.name}-${idx}`}
                                  className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 px-4 py-3 text-sm"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-semibold text-[#14243A]">{csr.name}</p>
                                    {safeCsrLink && (
                                      <a
                                        href={safeCsrLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                                      >
                                        Learn More <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                  </div>
                                  {csr.description && (
                                    <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                                      {csr.description}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {brandData.officialReferences.length > 0 && (
                        <div className="space-y-2 border-t border-slate-100 pt-4">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Official Sources &amp; Media References
                          </p>
                          <ul className="space-y-1.5 text-xs">
                            {brandData.officialReferences.map((url, idx) => {
                              const safeRef = sanitizeExternalUrl(url);
                              if (!safeRef) return null;
                              return (
                                <li key={`${safeRef}-${idx}`}>
                                  <a
                                    href={safeRef}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 break-all font-medium text-royal-600 hover:underline"
                                  >
                                    {safeRef} <ExternalLink className="h-3 w-3 shrink-0" />
                                  </a>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}

                {visibleRegistrations.length > 0 && (
                  <ProfileSectionCard
                    id="registrations"
                    icon={<ShieldCheck className="h-5 w-5" />}
                    title="Business Registrations & Certifications"
                    subtitle="Official business registrations, statutory licences, and industry certifications"
                  >
                    <div className="space-y-6">
                      {mainRegistrations.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Statutory &amp; Core Registrations
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {mainRegistrations.map((reg) => (
                              <div
                                key={reg.id}
                                className="rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-4 text-sm"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="font-semibold text-[#14243A]">
                                    {reg.registration_name}
                                  </p>
                                  {reg.verification_status === "verified" ? (
                                    <Badge variant="success" className="gap-1">
                                      <BadgeCheck className="h-3 w-3" /> Verified
                                    </Badge>
                                  ) : (
                                    <Badge variant="neutral">Self-Declared</Badge>
                                  )}
                                </div>
                                <p className="mt-1.5 font-mono text-xs font-semibold text-[#102B59]">
                                  {reg.registration_number}
                                </p>
                                {reg.registration_year && (
                                  <p className="mt-1 text-xs text-[#667085]">
                                    Registered Year: {reg.registration_year}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {additionalRegistrations.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                            Additional Registrations &amp; Industry Certifications
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {additionalRegistrations.map((reg) => (
                              <div
                                key={reg.id}
                                className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-4 text-sm"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="font-semibold text-[#14243A]">
                                    {reg.registration_name}
                                  </p>
                                  {reg.verification_status === "verified" ? (
                                    <Badge variant="success" className="gap-1">
                                      <BadgeCheck className="h-3 w-3" /> Verified
                                    </Badge>
                                  ) : (
                                    <Badge variant="neutral">Self-Declared</Badge>
                                  )}
                                </div>
                                <p className="mt-1.5 font-mono text-xs font-semibold text-[#102B59]">
                                  {reg.registration_number}
                                </p>
                                <div className="mt-1.5 space-y-0.5 text-xs text-[#667085]">
                                  {reg.registration_year && (
                                    <p>Year: {reg.registration_year}</p>
                                  )}
                                  {reg.issuing_authority && (
                                    <p>Issuing Authority: {reg.issuing_authority}</p>
                                  )}
                                  {(reg.valid_from || reg.valid_until) && (
                                    <p>
                                      Validity: {reg.valid_from || "—"} to{" "}
                                      {reg.valid_until || "Present"}
                                    </p>
                                  )}
                                  {reg.additional_information && (
                                    <p className="pt-1 text-[#475467]">
                                      {reg.additional_information}
                                    </p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </ProfileSectionCard>
                )}
              </>
            )}

            {/* Business / Organisation / Institution Structured Fields */}
            {!doctorData &&
              !individualData &&
              !iacData &&
              !wkaData &&
              !(categorySlug === "brand" && brandData) &&
              publicFields.length > 0 && (
                <ProfileSectionCard
                  id="specifications"
                  title={`${category?.singular_name || "Profile"} Specifications`}
                  subtitle="Verified category details, programs & capabilities"
                  icon={<Layers className="h-4.5 w-4.5" />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {publicFields.map((item) => {
                      const isArray = Array.isArray(item.value_json);
                      const isWide =
                        item.field?.field_type === "textarea" || isArray;
                      return (
                        <InfoTile
                          key={item.id}
                          fullWidth={isWide}
                          icon={getSpecificationIcon(item.field?.label)}
                          label={item.field?.label || "Detail"}
                        >
                          {isArray ? (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {(item.value_json as string[]).map((tag) => (
                                <Badge key={tag} variant="neutral">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <p className="whitespace-pre-line font-normal leading-relaxed text-[#14243A]">
                              {item.value_text}
                            </p>
                          )}
                        </InfoTile>
                      );
                    })}
                  </div>
                </ProfileSectionCard>
              )}

            {/* Custom Modular Sections (Additional Information) */}
            {visibleCustomSections.map((sec) => {
              const secMeta = extractSectionMetadata(sec);
              return (
                <ProfileSectionCard
                  key={sec.id}
                  id={`section-${sec.id}`}
                  title={sec.title}
                  icon={getSpecificationIcon(sec.title)}
                >
                  <div className="space-y-4">
                    {secMeta.imageUrl && (
                      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={secMeta.imageUrl}
                          alt={sec.title}
                          className="max-h-72 w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <ExpandableBio leadText={sec.content} collapseThreshold={600} />
                    {secMeta.link && (
                      <div>
                        <a
                          href={secMeta.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-700 hover:underline"
                        >
                          Reference Link <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    )}
                  </div>
                </ProfileSectionCard>
              );
            })}

            {/* Image Gallery */}
            {gallery.length > 0 && (
              <ProfileSectionCard
                id="gallery"
                title="Media Gallery"
                subtitle="Verified photographs & showcase imagery"
                icon={<ImageIcon className="h-4.5 w-4.5" />}
                rightSlot={
                  <Badge variant="outline" className="bg-white">
                    {gallery.length} {gallery.length === 1 ? "Photo" : "Photos"}
                  </Badge>
                }
              >
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {gallery.map((img) => (
                    <div
                      key={img.id}
                      className="group overflow-hidden rounded-xl border border-slate-200 bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.public_url}
                        alt={img.alt_text || profile.display_name}
                        className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
              </ProfileSectionCard>
            )}

            {/* Section F: Verified Member Reviews */}
            {!isPreview && profileReviews && (
              <ProfileReviewsSection
                profileId={profile.id}
                profileSlug={profile.slug}
                profileName={profile.display_name}
                profileCategoryLabel={category?.singular_name || category?.name}
                profileRole={profile.primary_industry_or_role || profile.tagline}
                profileLocation={[profile.city, profile.state, profile.country]
                  .filter(Boolean)
                  .join(", ")}
                profileOverview={profile.overview || profile.description}
                isAuthenticated={profileReviews.isAuthenticated}
                isOwnProfile={profileReviews.isOwnProfile}
                canSubmitReview={profileReviews.canSubmitReview}
                initialReviews={profileReviews.initialReviews}
                initialMyReview={profileReviews.initialMyReview}
              />
            )}
          </div>

          {/* Sticky Right Sidebar: Profile Record & Trust + Location & Contact */}
          <aside
            className={
              isPreview
                ? "space-y-6 lg:col-span-4 lg:sticky lg:top-20 lg:self-start"
                : "space-y-6 lg:col-span-4 lg:sticky lg:top-36 lg:self-start"
            }
          >
            {/* Section G: Profile Record & Trust */}
            <section
              id="trust-record"
              className="scroll-mt-36 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_14px_rgba(16,43,89,0.04)]"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-100 bg-[#102B59] px-5 py-3.5 text-white">
                <ShieldCheck className="h-4.5 w-4.5 text-[#F2D98B]" />
                <h2 className="font-serif text-base font-bold">Profile Record &amp; Trust</h2>
              </div>
              <div className="divide-y divide-slate-100 px-5 py-2 text-sm">
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#667085]">BizNexpedia ID</span>
                  <span className="font-mono text-xs font-bold text-[#14243A]">
                    {profile.biznex_id}
                  </span>
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#667085]">Category</span>
                  <span className="font-semibold text-[#14243A]">
                    {category?.singular_name || "Profile"}
                  </span>
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#667085]">Verification</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#14243A]">
                    {isVerified ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-[#A67C22]" />
                        Verified
                      </>
                    ) : (
                      "Standard Editorial"
                    )}
                  </span>
                </div>
                {isVerified && lastVerifiedDate && (
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#667085]">Last Verified</span>
                    <span className="text-xs font-medium text-[#14243A]">
                      {formatIstDateTime(lastVerifiedDate)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#667085]">Plan Tier</span>
                  {isPremiumActive ? (
                    <Badge variant="gold">Premium</Badge>
                  ) : (
                    <Badge variant="neutral">Free / Standard</Badge>
                  )}
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#667085]">Status</span>
                  <Badge
                    variant={profile.publication_status === "published" ? "success" : "neutral"}
                  >
                    {profile.publication_status === "published"
                      ? "Published"
                      : profile.editorial_status.replace(/_/g, " ")}
                  </Badge>
                </div>
              </div>
            </section>

            {/* Section H: Location & Contact */}
            <section
              id="contact"
              className="scroll-mt-36 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_14px_rgba(16,43,89,0.04)]"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-100 bg-[#F5F7FB] px-5 py-3.5">
                <MapPin className="h-4.5 w-4.5 text-[#102B59]" />
                <h2 className="font-serif text-base font-bold text-[#14243A]">
                  Location &amp; Contact
                </h2>
              </div>
              <div className="space-y-3.5 p-5 text-sm text-[#14243A]">
                {fullLocation && (
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200/70 bg-[#F5F7FB]/70 p-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#102B59]" />
                    <div className="space-y-1">
                      <p className="text-xs leading-relaxed text-[#14243A]">{fullLocation}</p>
                      {googleMapsHref && (
                        <ContactTrackLink
                          profileId={profile.id}
                          isPreview={isPreview}
                          href={googleMapsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                        >
                          View on Google Maps <ExternalLink className="h-3 w-3" />
                        </ContactTrackLink>
                      )}
                    </div>
                  </div>
                )}

                {canDisplayPremiumContact && profile.public_email && (
                  <ContactTrackLink
                    profileId={profile.id}
                    isPreview={isPreview}
                    href={`mailto:${profile.public_email}`}
                    className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-white p-3 text-xs font-semibold text-royal-700 transition-colors hover:border-royal-300 hover:bg-royal-50/40"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-[#102B59]" />
                    <span className="truncate">{profile.public_email}</span>
                  </ContactTrackLink>
                )}

                {canDisplayPremiumContact && profile.public_phone && (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-white p-3 text-xs font-semibold text-[#14243A]">
                    <Phone className="h-4 w-4 shrink-0 text-[#102B59]" />
                    <span>
                      {profile.public_phone_country_code} {profile.public_phone}
                    </span>
                  </div>
                )}

                {safeWebsite && (
                  <ContactTrackLink
                    profileId={profile.id}
                    isPreview={isPreview}
                    href={safeWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white p-3 text-xs font-semibold text-[#102B59] transition-colors hover:border-[#102B59]/40 hover:bg-[#F5F7FB]"
                  >
                    <span className="inline-flex items-center gap-2.5 truncate">
                      <Globe className="h-4 w-4 shrink-0 text-royal-600" />
                      <span className="truncate">Official Website</span>
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </ContactTrackLink>
                )}

                {whatsappHref && (
                  <ContactTrackLink
                    profileId={profile.id}
                    isPreview={isPreview}
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                    Connect on WhatsApp
                  </ContactTrackLink>
                )}

                {!canDisplayPremiumContact && (
                  <p className="rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 py-2.5 text-xs leading-relaxed text-[#667085]">
                    Direct contact details (phone, WhatsApp, Instagram, website &amp; Google Maps) are shown only on active Premium accounts.
                  </p>
                )}

                {socialEntries.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                      Official Channels
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {socialEntries.map((s) => (
                        <a
                          key={s.platform}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-slate-200 bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold capitalize text-[#14243A] transition-colors hover:border-[#D4AF37] hover:bg-amber-50/70"
                        >
                          {s.platform}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </aside>
        </div>

        {/* Bottom Related Profiles */}
        {!isPreview && relatedProfiles.length > 0 && (
          <section className="mt-12 border-t border-slate-200/90 pt-10">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                  Discover More in {category?.name || "Directory"}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-bold text-[#14243A]">
                  Related {category?.name || "Profiles"}
                </h2>
              </div>
              {category?.slug && (
                <Link
                  href={`/categories/${category.slug}`}
                  className="text-sm font-semibold text-royal-600 hover:text-royal-700 hover:underline"
                >
                  Browse all {category.name} &rarr;
                </Link>
              )}
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {relatedProfiles.map((rel) => (
                <PublicProfileCard key={rel.id} profile={rel} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
