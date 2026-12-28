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
 * Renders an uploaded profile cover image (`object-cover`) with automatic fallback
 * to BizNexpedia's consistent dark navy identity banner (`#102B59`).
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
      {/* Always paint solid dark navy base + gradient so missing/loading images never flash grey */}
      <div
        aria-hidden="true"
        data-default-banner="dark-navy"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundColor: DEFAULT_NAVY_BANNER_COLOR,
          backgroundImage: DEFAULT_NAVY_BANNER_GRADIENT,
        }}
      />

      {!showUploadedImage && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(ellipse at 85% 15%, rgba(59, 110, 246, 0.22) 0%, transparent 55%), radial-gradient(circle at 15% 85%, rgba(212, 175, 55, 0.12) 0%, transparent 50%)",
          }}
        />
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
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          backgroundImage:
            "linear-gradient(to top, rgba(10, 27, 54, 0.42) 0%, rgba(16, 43, 89, 0) 55%, rgba(10, 27, 54, 0.18) 100%)",
        }}
      />
    </>
  );
}
