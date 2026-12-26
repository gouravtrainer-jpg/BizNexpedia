import Link from "next/link";
import { BadgeCheck, MapPin, ArrowUpRight, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MemberAvatar } from "@/components/shared/member-avatar";
import type { PublicProfileSummary } from "@/types/database";

export function PublicProfileCard({ profile }: { profile: PublicProfileSummary }) {
  return (
    <Card className="group flex h-full flex-col overflow-hidden border-slate-200 transition-all hover:border-royal-300 hover:shadow-md">
      <div className="relative h-24 w-full bg-gradient-to-r from-navy-800 to-navy-700">
        {profile.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.cover_url}
            alt={`${profile.display_name} cover`}
            className="h-full w-full object-cover opacity-90"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(circle_at_top_right,rgba(29,78,216,0.35),transparent_60%)]" />
        )}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {profile.category?.singular_name && (
            <Badge variant="outline" className="bg-white/95 text-navy-800 shadow-sm">
              {profile.category.singular_name}
            </Badge>
          )}
        </div>
      </div>

      <CardContent className="relative flex flex-1 flex-col px-5 pb-5 pt-0">
        <div className="-mt-8 mb-3 flex items-end justify-between">
          <MemberAvatar
            src={profile.logo_url}
            name={profile.display_name}
            accountType={
              profile.category?.slug === "individual" || profile.category?.slug === "doctor"
                ? "individual"
                : "business"
            }
            size="lg"
            shape={
              profile.category?.slug === "individual" || profile.category?.slug === "doctor"
                ? "circle"
                : "rounded"
            }
            className="bg-white shadow-sm"
          />
          {profile.verification_status === "verified" && (
            <Badge variant="gold" className="gap-1">
              <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
              Verified
            </Badge>
          )}
        </div>

        <div className="flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/profiles/${profile.slug}`}
              className="font-serif text-lg font-semibold leading-snug text-navy-900 group-hover:text-royal-600"
            >
              {profile.display_name}
            </Link>
          </div>
          {profile.primary_industry_or_role && (
            <p className="text-xs font-medium text-royal-700">
              {profile.primary_industry_or_role}
            </p>
          )}
          <p className="line-clamp-2 text-sm text-slate-600">
            {profile.tagline || profile.overview || "Published knowledge profile on BizNexpedia."}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {[profile.city, profile.state].filter(Boolean).join(", ") || "India"}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href={`/profiles/${profile.slug}#reviews`}
              className="inline-flex items-center gap-1 font-medium text-amber-700 hover:text-royal-600"
              title="Paid members can review this profile"
            >
              <Star className="h-3.5 w-3.5 text-gold-500" /> Review
            </Link>
            <Link
              href={`/profiles/${profile.slug}`}
              className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:text-royal-600"
            >
              View <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
