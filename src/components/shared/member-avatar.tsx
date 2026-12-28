"use client";

import { useEffect, useState } from "react";
import { Building2, Check, User } from "lucide-react";
import { cn, sanitizeExternalUrl } from "@/lib/utils";
import type { AccountType } from "@/types/database";

export type MemberAvatarSize = "xs" | "sm" | "md" | "lg" | "card" | "xl";

const SIZE_CLASSES: Record<
  MemberAvatarSize,
  {
    outer: string;
    innerText: string;
    icon: string;
    badge: string;
    badgeIcon: string;
    ringPad: string;
  }
> = {
  xs: {
    outer: "h-7 w-7",
    innerText: "text-[11px]",
    icon: "h-3.5 w-3.5",
    badge: "h-3.5 w-3.5 -bottom-0.5 -right-0.5",
    badgeIcon: "h-2 w-2",
    ringPad: "p-[1.5px]",
  },
  sm: {
    outer: "h-9 w-9",
    innerText: "text-xs",
    icon: "h-4 w-4",
    badge: "h-4 w-4 -bottom-0.5 -right-0.5",
    badgeIcon: "h-2.5 w-2.5",
    ringPad: "p-[2px]",
  },
  md: {
    outer: "h-11 w-11",
    innerText: "text-sm",
    icon: "h-5 w-5",
    badge: "h-4.5 w-4.5 -bottom-0.5 -right-0.5",
    badgeIcon: "h-2.5 w-2.5",
    ringPad: "p-[2px]",
  },
  lg: {
    outer: "h-16 w-16",
    innerText: "text-lg",
    icon: "h-7 w-7",
    badge: "h-5 w-5 bottom-0 right-0",
    badgeIcon: "h-3 w-3",
    ringPad: "p-[2.5px]",
  },
  card: {
    outer: "h-20 w-20",
    innerText: "text-xl",
    icon: "h-8 w-8",
    badge: "h-5 w-5 bottom-0.5 right-0.5",
    badgeIcon: "h-3 w-3",
    ringPad: "p-[3px]",
  },
  xl: {
    outer: "h-24 w-24",
    innerText: "text-2xl",
    icon: "h-10 w-10",
    badge: "h-6 w-6 bottom-0.5 right-0.5",
    badgeIcon: "h-3.5 w-3.5",
    ringPad: "p-[3px]",
  },
};

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name ?? "").trim();
  if (source.length > 0) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const emailHead = (email ?? "").split("@")[0]?.trim() ?? "";
  return emailHead ? emailHead.slice(0, 2).toUpperCase() : "BN";
}

export function getMemberAvatarTooltip(
  accountType: AccountType,
  isPremiumActive: boolean
): string | undefined {
  if (!isPremiumActive) return undefined;
  return accountType === "business"
    ? "Premium Business Member"
    : "Premium Member – Active Subscription";
}

export interface MemberAvatarProps {
  src?: string | null;
  name?: string | null;
  email?: string | null;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  size?: MemberAvatarSize;
  shape?: "circle" | "rounded";
  className?: string;
}

export function MemberAvatar({
  src,
  name,
  email,
  accountType = "individual",
  isPremiumActive = false,
  size = "sm",
  shape = "circle",
  className,
}: MemberAvatarProps) {
  const safeSrc = sanitizeExternalUrl(src ?? "");
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [safeSrc]);

  const metrics = SIZE_CLASSES[size];
  const tooltip = getMemberAvatarTooltip(accountType, isPremiumActive);
  const initials = getInitials(name, email);
  const isBusiness = accountType === "business";
  const radiusClass = shape === "rounded" && !isBusiness ? "rounded-2xl" : shape === "rounded" ? "rounded-2xl" : "rounded-full";
  const frameRadiusClass = shape === "rounded" ? "rounded-[18px]" : "rounded-full";

  const frameGradient = !isPremiumActive
    ? "bg-transparent"
    : isBusiness
    ? "bg-gradient-to-tr from-navy-900 via-royal-600 to-gold-400 shadow-sm"
    : "bg-gradient-to-tr from-royal-600 via-sky-500 to-gold-400 shadow-sm";

  return (
    <span
      title={tooltip}
      aria-label={tooltip || `${name || "Member"} avatar`}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center transition-transform duration-150",
        metrics.outer,
        isPremiumActive && [frameGradient, metrics.ringPad, frameRadiusClass],
        !isPremiumActive && radiusClass,
        className
      )}
    >
      <span
        className={cn(
          "flex h-full w-full items-center justify-center overflow-hidden border border-slate-200 bg-slate-100 text-navy-900",
          isPremiumActive && "border-white bg-white",
          radiusClass
        )}
      >
        {safeSrc && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeSrc}
            alt={name ? `${name} profile photo` : "Member profile photo"}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span
            className={cn(
              "flex h-full w-full items-center justify-center font-semibold select-none",
              isBusiness
                ? "bg-navy-800 text-gold-300"
                : "bg-royal-50 text-royal-800",
              metrics.innerText
            )}
          >
            {initials || (isBusiness ? <Building2 className={metrics.icon} /> : <User className={metrics.icon} />)}
          </span>
        )}
      </span>

      {isPremiumActive && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inline-flex items-center justify-center rounded-full ring-2 ring-white shadow-sm",
            isBusiness ? "bg-navy-900 text-gold-300" : "bg-royal-600 text-white",
            metrics.badge
          )}
        >
          <Check className={cn("stroke-[3]", metrics.badgeIcon)} />
        </span>
      )}
    </span>
  );
}
