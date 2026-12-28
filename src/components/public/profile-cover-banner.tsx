"use client";

import { useEffect, useState } from "react";
import { cn, sanitizeExternalUrl } from "@/lib/utils";
import {
  getCategoryVisualTheme,
  type CoverPatternKind,
} from "@/lib/data/category-themes";

function CoverPatternLayer({ kind }: { kind: CoverPatternKind }) {
  const patternId = `bnp-cover-pattern-${kind}`;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.16] mix-blend-overlay"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {kind === "dots" && (
          <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.4" fill="white" />
            <circle cx="13" cy="13" r="1.1" fill="white" fillOpacity="0.65" />
          </pattern>
        )}
        {kind === "grid" && (
          <pattern id={patternId} width="28" height="28" patternUnits="userSpaceOnUse">
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              stroke="white"
              strokeWidth="0.9"
            />
            <circle cx="28" cy="28" r="1.2" fill="white" />
          </pattern>
        )}
        {kind === "waves" && (
          <pattern id={patternId} width="48" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M0 12 Q 12 4, 24 12 T 48 12"
              fill="none"
              stroke="white"
              strokeWidth="1.2"
            />
            <path
              d="M0 20 Q 12 12, 24 20 T 48 20"
              fill="none"
              stroke="white"
              strokeWidth="0.8"
              strokeOpacity="0.6"
            />
          </pattern>
        )}
        {kind === "rings" && (
          <pattern id={patternId} width="40" height="40" patternUnits="userSpaceOnUse">
            <circle
              cx="20"
              cy="20"
              r="14"
              fill="none"
              stroke="white"
              strokeWidth="0.9"
            />
            <circle
              cx="20"
              cy="20"
              r="6"
              fill="none"
              stroke="white"
              strokeWidth="0.9"
              strokeOpacity="0.7"
            />
          </pattern>
        )}
        {kind === "arches" && (
          <pattern id={patternId} width="32" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M0 32 V16 A16 16 0 0 1 32 16 V32"
              fill="none"
              stroke="white"
              strokeWidth="1"
            />
          </pattern>
        )}
        {kind === "pulse" && (
          <pattern id={patternId} width="44" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M0 16 H12 L16 8 L22 24 L27 12 L31 16 H44"
              fill="none"
              stroke="white"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M36 6 V10 M34 8 H38"
              fill="none"
              stroke="white"
              strokeWidth="1"
              strokeOpacity="0.75"
              strokeLinecap="round"
            />
          </pattern>
        )}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

interface ProfileCoverBannerProps {
  coverUrl?: string | null;
  displayName: string;
  categorySlug?: string | null;
  imageClassName?: string;
}

/**
 * Renders an uploaded profile cover image with automatic fallback to a
 * category-themed premium gradient banner and subtle geometric artwork.
 */
export function ProfileCoverBanner({
  coverUrl,
  displayName,
  categorySlug,
  imageClassName,
}: ProfileCoverBannerProps) {
  const theme = getCategoryVisualTheme(categorySlug);
  const safeCoverUrl = sanitizeExternalUrl(coverUrl ?? "");
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeCoverUrl]);

  const showImage = Boolean(safeCoverUrl && !imgFailed);

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-br",
          theme.coverGradient
        )}
      />
      {!showImage && (
        <>
          <div
            aria-hidden="true"
            className={cn("pointer-events-none absolute inset-0", theme.coverGlow)}
          />
          <div
            aria-hidden="true"
            className={cn("pointer-events-none absolute inset-0", theme.coverSecondaryGlow)}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/[0.08] blur-2xl"
          />
          <CoverPatternLayer kind={theme.patternKind} />
        </>
      )}
      {safeCoverUrl && !imgFailed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeCoverUrl}
          alt={`${displayName} cover banner`}
          onError={() => setImgFailed(true)}
          className={cn(
            "relative z-[1] h-full w-full object-cover",
            imageClassName
          )}
          loading="lazy"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-navy-900/45 via-transparent to-navy-900/20"
      />
    </>
  );
}
