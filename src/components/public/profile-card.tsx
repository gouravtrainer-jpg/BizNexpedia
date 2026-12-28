import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Briefcase, Eye, MapPin, Sparkles, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MemberAvatar } from "@/components/shared/member-avatar";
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
    <Card className="group relative flex h-full flex-col overflow-hidden rounded-2xl border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-royal-300/90 hover:shadow-[0_14px_32px_rgba(11,31,58,0.10)]">
      {/* Subtle Category Top Accent Hairline */}
      <div
        aria-hidden="true"
        className={`h-1 w-full bg-gradient-to-r ${theme.accentBarClasses}`}
      />

      {/* Cover Banner */}
      <div
        className={`relative h-32 w-full overflow-hidden bg-gradient-to-br ${theme.coverGradient}`}
      >
        {profile.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.cover_url}
            alt={`${profile.display_name} cover banner`}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className={`h-full w-full ${theme.coverGlow}`} />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy-900/55 via-navy-900/10 to-transparent" />

        {/* Featured & Category Badges */}
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <div>
            {profile.is_featured && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-300/80 bg-gold-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-gold-900 shadow-sm backdrop-blur-sm">
                <Sparkles className="h-3 w-3 text-gold-600" />
                Featured
              </span>
            )}
          </div>

          {profile.category?.singular_name && (
            <Badge
              variant="outline"
              className={`gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-sm ${theme.pillClasses}`}
            >
              <CategoryIcon className="h-3 w-3 shrink-0" />
              {profile.category.singular_name}
            </Badge>
          )}
        </div>
      </div>

      {/* Card Body */}
      <CardContent className="relative flex flex-1 flex-col px-5 pb-5 pt-0">
        {/* Overlapping Profile Avatar + Verification Status */}
        <div className="-mt-9 mb-3.5 flex items-end justify-between gap-3">
          <div
            className={`bg-white p-1 shadow-md ring-1 ring-slate-200/80 ${
              isPerson ? "rounded-full" : "rounded-2xl"
            }`}
          >
            <MemberAvatar
              src={profile.logo_url}
              name={profile.display_name}
              accountType={isPerson ? "individual" : "business"}
              size="lg"
              shape={isPerson ? "circle" : "rounded"}
            />
          </div>

          {profile.verification_status === "verified" && (
            <Badge variant="gold" className="mb-1 gap-1 rounded-full px-2.5 py-0.5 text-[11px] shadow-xs">
              <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
              Verified
            </Badge>
          )}
        </div>

        {/* Name, Role/Specialty, Description */}
        <div className="flex-1 space-y-2">
          <div>
            <Link
              href={`/profiles/${profile.slug}`}
              className="font-serif text-[19px] font-bold leading-snug text-navy-900 transition-colors group-hover:text-royal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
            >
              {profile.display_name}
            </Link>

            {roleLabel && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-royal-700">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-royal-500" />
                <span className="line-clamp-1">{roleLabel}</span>
              </p>
            )}
          </div>

          <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">
            {summaryText}
          </p>
        </div>

        {/* Metadata Strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{locationText}</span>
          </span>

          <div className="flex items-center gap-2.5">
            {hasViews && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Eye className="h-3 w-3 text-slate-400" />
                {profile.view_count.toLocaleString("en-IN")}
              </span>
            )}
            <span className="font-mono text-[10px] text-slate-400">{theme.code}</span>
          </div>
        </div>

        {/* Tactile Actions Footer */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3.5">
          <Link
            href={`/profiles/${profile.slug}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-royal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
          >
            View Profile
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>

          <Link
            href={`/profiles/${profile.slug}#reviews`}
            title="Read reviews or leave a verified review"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-navy-800 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
          >
            <Star className="h-3.5 w-3.5 text-gold-500" />
            Reviews
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
