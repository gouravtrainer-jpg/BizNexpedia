"use client";

import { useEffect, useState } from "react";
import { Building2, User } from "lucide-react";
import { cn, sanitizeExternalUrl } from "@/lib/utils";

export type GoldSquareAvatarVariant = "card" | "detail";

const VARIANT_CLASSES: Record<
  GoldSquareAvatarVariant,
  {
    outerSize: string;
    initialsText: string;
    iconSize: string;
  }
> = {
  card: {
    outerSize: "h-[104px] w-[104px]",
    initialsText: "text-2xl",
    iconSize: "h-9 w-9",
  },
  detail: {
    outerSize: "h-[104px] w-[104px] sm:h-[120px] sm:w-[120px]",
    initialsText: "text-2xl sm:text-3xl",
    iconSize: "h-10 w-10",
  },
};

function getInitials(name?: string | null): string {
  const clean = (name ?? "").trim();
  if (!clean) return "BN";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

interface GoldSquareAvatarProps {
  src?: string | null;
  name?: string | null;
  isPerson?: boolean;
  variant?: GoldSquareAvatarVariant;
  className?: string;
}

/**
 * 1:1 rounded-square profile image container with a layered metallic gold frame
 * (#F2D98B -> #D4AF37 -> #A67C22), thin separation border, soft elevation shadow,
 * and automatic dark-navy/gold initials fallback.
 */
export function GoldSquareAvatar({
  src,
  name,
  isPerson = true,
  variant = "card",
  className,
}: GoldSquareAvatarProps) {
  const safeSrc = sanitizeExternalUrl(src ?? "");
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeSrc]);

  const metrics = VARIANT_CLASSES[variant];
  const initials = getInitials(name);

  return (
    <div
      data-avatar-frame="gold-square"
      aria-label={name ? `${name} profile photo` : "Profile photo"}
      className={cn(
        "relative inline-flex aspect-square shrink-0 rounded-[14px] p-[3px] shadow-[0_10px_24px_rgba(11,31,58,0.22)] ring-1 ring-[#A67C22]/70",
        metrics.outerSize,
        className
      )}
      style={{
        backgroundImage:
          "linear-gradient(135deg, #F2D98B 0%, #D4AF37 48%, #A67C22 100%)",
      }}
    >
      <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-white p-[2.5px] ring-1 ring-[#A67C22]/30">
        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-[9px] bg-white">
          {safeSrc && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={safeSrc}
              alt={name ? `${name} portrait` : "Profile portrait"}
              width={variant === "detail" ? 120 : 104}
              height={variant === "detail" ? 120 : 104}
              loading={variant === "card" ? "lazy" : "eager"}
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <span
              className={cn(
                "flex h-full w-full select-none items-center justify-center font-serif font-bold tracking-wide text-[#F2D98B]",
                metrics.initialsText
              )}
              style={{
                backgroundImage:
                  "linear-gradient(145deg, #173B70 0%, #102B59 60%, #0A1B36 100%)",
              }}
            >
              {initials ||
                (isPerson ? (
                  <User className={metrics.iconSize} />
                ) : (
                  <Building2 className={metrics.iconSize} />
                ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
