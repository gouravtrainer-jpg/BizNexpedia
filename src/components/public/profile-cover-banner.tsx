"use client";

import { useEffect, useState } from "react";
import { cn, sanitizeExternalUrl } from "@/lib/utils";
import {
  DEFAULT_NAVY_BANNER_COLOR,
  DEFAULT_NAVY_BANNER_GRADIENT,
} from "@/lib/data/category-themes";

interface ProfileCoverBannerProps {
  coverUrl?: string | null;
  displayName: string;
  imageClassName?: string;
}

/**
 * Renders an uploaded profile cover image (`object-cover`) at its exact original
 * colors on a clean white canvas, or falls back automatically to BizNexpedia's
 * consistent dark navy identity banner (`#102B59`) when no cover exists or fails to load.
 */
export function ProfileCoverBanner({
  coverUrl,
  displayName,
  imageClassName,
}: ProfileCoverBannerProps) {
  const safeCoverUrl = sanitizeExternalUrl(coverUrl ?? "");
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeCoverUrl]);

  const showUploadedImage = Boolean(safeCoverUrl && !imgFailed);

  return (
    <>
      {!showUploadedImage ? (
        <>
          <div
            aria-hidden="true"
            data-default-banner="dark-navy"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundColor: DEFAULT_NAVY_BANNER_COLOR,
              backgroundImage: DEFAULT_NAVY_BANNER_GRADIENT,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(ellipse at 85% 15%, rgba(59, 110, 246, 0.22) 0%, transparent 55%), radial-gradient(circle at 15% 85%, rgba(212, 175, 55, 0.12) 0%, transparent 50%)",
            }}
          />
        </>
      ) : (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-white" />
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
    </>
  );
}
