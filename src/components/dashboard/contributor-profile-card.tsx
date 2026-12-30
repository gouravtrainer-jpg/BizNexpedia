"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  Briefcase,
  Building2,
  Crown,
  Eye,
  ExternalLink,
  Globe,
  Landmark,
  MapPin,
  Pencil,
  User,
  Users,
} from "lucide-react";
import { DeleteProfileDialog } from "@/components/dashboard/delete-profile-dialog";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ProfileShareDialog } from "@/components/shared/profile-share-dialog";
import {
  EditorialStatusBadge,
  PaymentStatusBadge,
  PublicationStatusBadge,
  VerificationStatusBadge,
} from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { isProfileEligibleForPublicSharing } from "@/lib/profiles/sharing";
import { sanitizeExternalUrl } from "@/lib/utils";
import type {
  AccountType,
  CategorySlug,
  EditorialStatus,
  PaymentStatus,
  ProfileEditRequestRecord,
  PublicationStatus,
  SubscriptionStatus,
  VerificationStatus,
} from "@/types/database";

export interface ContributorProfileCardData {
  id: string;
  slug: string;
  biznex_id: string;
  display_name: string;
  tagline: string | null;
  primary_industry_or_role: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  logo_url: string | null;
  cover_url: string | null;
  editorial_status: EditorialStatus;
  publication_status: PublicationStatus;
  payment_status: PaymentStatus;
  verification_status: VerificationStatus;
  subscription_status: SubscriptionStatus;
  updated_at: string;
  category?: {
    singular_name?: string | null;
    slug?: CategorySlug | string | null;
  } | null;
}

function renderCategoryWatermark(slug?: string | null) {
  switch (slug) {
    case "individual":
    case "iac":
    case "wka":
      return <User className="h-14 w-14 text-white/10" aria-hidden="true" />;
    case "brand":
      return <Award className="h-14 w-14 text-white/10" aria-hidden="true" />;
    case "organisation":
      return <Users className="h-14 w-14 text-white/10" aria-hidden="true" />;
    case "institution":
      return <Landmark className="h-14 w-14 text-white/10" aria-hidden="true" />;
    default:
      return <Building2 className="h-14 w-14 text-white/10" aria-hidden="true" />;
  }
}

export function ContributorProfileCard({
  profile,
  latestEditReq,
  isAccountPremium = false,
  appUrl,
}: {
  profile: ContributorProfileCardData;
  latestEditReq: ProfileEditRequestRecord | null;
  isAccountPremium?: boolean;
  appUrl?: string;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [removed, setRemoved] = useState(false);

  if (removed) {
    return null;
  }

  const safeCoverUrl = coverFailed ? null : sanitizeExternalUrl(profile.cover_url);
  const categorySlug = profile.category?.slug ?? "business";
  const categoryLabel = profile.category?.singular_name || "Profile";
  const accountType: AccountType =
    categorySlug === "individual" ? "individual" : "business";

  // Single source of truth: strictly reflects server-verified active subscription entitlement
  const isPremiumProfile = Boolean(isAccountPremium);

  const editStatus = resolveContributorProfileEditStatus(
    profile.editorial_status,
    latestEditReq
  );
  const shareEligible = isProfileEligibleForPublicSharing({
    editorial_status: profile.editorial_status,
    publication_status: profile.publication_status,
    slug: profile.slug,
  });

  const locationLabel = [profile.city, profile.state, profile.country]
    .filter((part) => Boolean(part && part.trim().length > 0))
    .join(", ");

  const editButtonLabel = editStatus.isStagedEdit
    ? "Edit Updated Profile"
    : editStatus.canEdit
    ? "Edit Profile"
    : "View Status";

  return (
    <Card className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-royal-300 hover:shadow-md">
      {/* Cover / Banner */}
      <div className="relative h-32 w-full overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-royal-800">
        {safeCoverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeCoverUrl}
            alt={`${profile.display_name} cover banner`}
            onError={() => setCoverFailed(true)}
            loading="lazy"
            className="h-full w-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(29,78,216,0.38),transparent_65%)]" />
            <div className="absolute bottom-2 right-4">
              {renderCategoryWatermark(categorySlug)}
            </div>
          </>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy-950/60 via-navy-950/15 to-transparent" />

        {/* Category & Plan Badges */}
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <Badge
            variant="outline"
            className="border-white/60 bg-white/95 text-navy-900 shadow-sm backdrop-blur-xs"
          >
            {categoryLabel}
          </Badge>

          {isPremiumProfile ? (
            <Badge
              variant="gold"
              className="gap-1 border-gold-300 bg-gold-50/95 text-gold-900 shadow-sm"
            >
              <Crown className="h-3 w-3 text-gold-600" />
              Premium
            </Badge>
          ) : (
            <Badge
              variant="neutral"
              className="border-white/60 bg-white/90 text-slate-700 shadow-sm"
            >
              Free / Standard
            </Badge>
          )}
        </div>
      </div>

      {/* Main Content */}
      <CardContent className="relative flex flex-1 flex-col px-5 pb-4 pt-0">
        {/* Overlapping Logo / Avatar & Verification */}
        <div className="-mt-8 mb-3 flex items-end justify-between gap-2">
          <MemberAvatar
            src={profile.logo_url}
            name={profile.display_name}
            accountType={accountType}
            isPremiumActive={isPremiumProfile}
            size="lg"
            shape={categorySlug === "individual" ? "circle" : "rounded"}
            className="bg-white shadow-sm ring-2 ring-white"
          />
          <VerificationStatusBadge status={profile.verification_status} />
        </div>

        {/* Identity Header */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
              {profile.biznex_id}
            </span>
          </div>

          <h2 className="font-serif text-lg font-bold leading-snug text-navy-900 line-clamp-2">
            <Link
              href={`/dashboard/profiles/${profile.id}/preview`}
              className="transition-colors hover:text-royal-600"
            >
              {profile.display_name}
            </Link>
          </h2>

          {profile.tagline && profile.tagline.trim().length > 0 && (
            <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">
              {profile.tagline}
            </p>
          )}
        </div>

        {/* Industry & Location Metadata */}
        {(profile.primary_industry_or_role || locationLabel) && (
          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
            {profile.primary_industry_or_role && (
              <div className="flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-royal-600" />
                <span className="truncate font-medium text-navy-800">
                  {profile.primary_industry_or_role}
                </span>
              </div>
            )}
            {locationLabel && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{locationLabel}</span>
              </div>
            )}
          </div>
        )}

        {/* Status Matrix */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <EditorialStatusBadge status={profile.editorial_status} />
          <PublicationStatusBadge status={profile.publication_status} />
          {profile.payment_status !== "not_required" && (
            <PaymentStatusBadge status={profile.payment_status} />
          )}
        </div>

        {/* Preserved Admin-Authorized Edit Request Controls */}
        {profile.editorial_status === "approved" && (
          <div className="mt-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
            <ProfileEditRequestControls
              profileId={profile.id}
              displayName={profile.display_name}
              biznexId={profile.biznex_id}
              editorialStatus={profile.editorial_status}
              latestRequest={latestEditReq}
              compact
            />
          </div>
        )}
      </CardContent>

      {/* Footer Actions */}
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/profiles/${profile.id}/preview`}>
            <Eye className="h-3.5 w-3.5" />
            Preview
          </Link>
        </Button>

        <Button
          asChild
          variant={editStatus.canEdit ? "royal" : "outline"}
          size="sm"
        >
          <Link href={`/dashboard/profiles/${profile.id}/edit`}>
            <Pencil className="h-3.5 w-3.5" />
            {editButtonLabel}
          </Link>
        </Button>

        {shareEligible && (
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/profiles/${profile.slug}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Globe className="h-3.5 w-3.5" />
              View Profile
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </Link>
          </Button>
        )}

        {shareEligible && (
          <ProfileShareDialog
            displayName={profile.display_name}
            slug={profile.slug}
            tagline={profile.tagline}
            logoUrl={profile.logo_url}
            biznexId={profile.biznex_id}
            categoryName={categoryLabel}
            accountType={accountType}
            isPremiumActive={isPremiumProfile}
            editorialStatus={profile.editorial_status}
            publicationStatus={profile.publication_status}
            appUrl={appUrl}
            buttonLabel="Share"
            buttonVariant="outline"
            buttonSize="sm"
          />
        )}

        <DeleteProfileDialog
          profileId={profile.id}
          displayName={profile.display_name}
          biznexId={profile.biznex_id}
          editorialStatus={profile.editorial_status}
          publicationStatus={profile.publication_status}
          onDeleted={() => setRemoved(true)}
        />
      </div>
    </Card>
  );
}
