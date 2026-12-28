import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Briefcase, Eye, MapPin, Sparkles, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ProfileCoverBanner } from "@/components/public/profile-cover-banner";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import type { PublicProfileSummary } from "@/types/database";

export function PublicProfileCard({ profile }: { profile: PublicProfileSummary }) {
  const categorySlug = profile.category?.slug ?? "business";
  const theme = getCategoryVisualTheme(categorySlug);
  const CategoryIcon = theme.Icon;
  const isPerson = categorySlug === "individual" || categorySlug === "doctor";
  const locationText = [profile.city, profile.state].filter(Boolean).join(", ") || "India";
  const summaryText =
    profile.tagline || profile.overview || "Editorially reviewed profile on BizNexpedia.";
  const roleLabel = profile.primary_industry_or_role?.trim() || "";
  const hasViews = Number(profile.view_count ?? 0) > 0;

  return (
    <Card className="group relative flex h-full flex-col overflow-hidden rounded-2xl border-slate-200/90 bg-white shadow-[0_2px_14px_rgba(11,31,58,0.05)] transition-all duration-300 hover:-translate-y-1 hover:border-royal-300/90 hover:shadow-[0_16px_36px_rgba(11,31,58,0.11)]">
      {/* Subtle Category Top Accent Hairline */}
      <div
        aria-hidden="true"
        className={`h-1 w-full bg-gradient-to-r ${theme.accentBarClasses}`}
      />

      {/* Cover Banner */}
      <div className="relative h-36 w-full overflow-hidden">
        <ProfileCoverBanner
          coverUrl={profile.cover_url}
          displayName={profile.display_name}
          categorySlug={categorySlug}
          imageClassName="transition-transform duration-500 group-hover:scale-[1.03]"
        />

        {/* Featured & Category Badges */}
        <div className="absolute inset-x-3.5 top-3.5 z-10 flex items-start justify-between gap-2">
          <div>
            {profile.is_featured && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-300/90 bg-gold-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-gold-900 shadow-sm backdrop-blur-md">
                <Sparkles className="h-3 w-3 text-gold-600" />
                Featured
              </span>
            )}
          </div>

          {profile.category?.singular_name && (
            <Badge
              variant="outline"
              className={`gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-md ${theme.pillClasses}`}
            >
              <CategoryIcon className="h-3 w-3 shrink-0" />
              {profile.category.singular_name}
            </Badge>
          )}
        </div>
      </div>

      {/* Card Body */}
      <CardContent className="relative flex flex-1 flex-col px-5 pb-5 pt-0 sm:px-6 sm:pb-6">
        {/* Prominent Circular Profile Avatar + Verification Badge */}
        <div className="relative z-10 -mt-11 mb-4 flex items-end justify-between gap-3">
          <div className="rounded-full bg-white p-1 shadow-[0_8px_22px_rgba(11,31,58,0.18)] ring-1 ring-slate-900/10">
            <MemberAvatar
              src={profile.logo_url}
              name={profile.display_name}
              accountType={isPerson ? "individual" : "business"}
              size="card"
              shape="circle"
            />
          </div>

          {profile.verification_status === "verified" && (
            <Badge
              variant="gold"
              className="mb-1.5 gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs"
            >
              <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
              Verified
            </Badge>
          )}
        </div>

        {/* Distinct Name, Professional Role, and Summary Hierarchy */}
        <div className="flex-1">
          <h3 className="min-w-0">
            <Link
              href={`/profiles/${profile.slug}`}
              className="block line-clamp-2 rounded-sm font-serif text-[20px] font-bold leading-[1.25] tracking-[-0.01em] text-navy-900 transition-colors group-hover:text-royal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-2"
            >
              {profile.display_name}
            </Link>
          </h3>

          {roleLabel && (
            <div
              className={`mt-2 flex items-start gap-1.5 text-[13px] font-semibold leading-snug ${theme.roleTextClasses}`}
            >
              <Briefcase className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-80" />
              <p className="min-w-0 line-clamp-2 break-words">{roleLabel}</p>
            </div>
          )}

          <p className="mt-2.5 line-clamp-2 text-[13.5px] leading-relaxed text-slate-600">
            {summaryText}
          </p>
        </div>

        {/* Metadata Strip */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{locationText}</span>
          </span>

          <div className="flex shrink-0 items-center gap-2.5">
            {hasViews && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Eye className="h-3 w-3 text-slate-400" />
                {profile.view_count.toLocaleString("en-IN")}
              </span>
            )}
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
              {theme.code}
            </span>
          </div>
        </div>

        {/* Tactile Action Footer */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <Link
            href={`/profiles/${profile.slug}`}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 text-[13px] font-semibold text-white shadow-xs transition-all hover:bg-royal-700 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-1"
          >
            View Profile
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>

          <Link
            href={`/profiles/${profile.slug}#reviews`}
            title="Read reviews or leave a verified review"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-[13px] font-semibold text-navy-800 transition-all hover:border-amber-300 hover:bg-amber-50 hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-1"
          >
            <Star className="h-3.5 w-3.5 text-gold-500" />
            Reviews
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
