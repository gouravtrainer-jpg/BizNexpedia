"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Share2,
  Smartphone,
  X,
} from "lucide-react";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildProfileShareLinks,
  isProfileEligibleForPublicSharing,
} from "@/lib/profiles/sharing";
import type {
  AccountType,
  EditorialStatus,
  PublicationStatus,
} from "@/types/database";

export interface ProfileShareDialogProps {
  displayName: string;
  slug: string;
  tagline?: string | null;
  logoUrl?: string | null;
  biznexId?: string;
  categoryName?: string | null;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  editorialStatus: EditorialStatus;
  publicationStatus: PublicationStatus;
  appUrl?: string;
  buttonLabel?: string;
  buttonVariant?: "outline" | "royal" | "ghost";
  buttonSize?: "sm" | "default";
  className?: string;
}

export function ProfileShareDialog({
  displayName,
  slug,
  tagline,
  logoUrl,
  biznexId,
  categoryName,
  accountType = "individual",
  isPremiumActive = false,
  editorialStatus,
  publicationStatus,
  appUrl,
  buttonLabel = "Share Profile",
  buttonVariant = "outline",
  buttonSize = "sm",
  className,
}: ProfileShareDialogProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();

  const isEligible = isProfileEligibleForPublicSharing({
    editorial_status: editorialStatus,
    publication_status: publicationStatus,
    slug,
  });

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!isEligible) {
    return null;
  }

  const { publicUrl, whatsappUrl, linkedinUrl, facebookUrl } =
    buildProfileShareLinks({
      displayName,
      slug,
      tagline,
      appUrl,
    });

  async function handleCopyLink() {
    setCopyFeedback(null);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(publicUrl);
      } else if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
        document.execCommand("copy");
      }
      setCopied(true);
      setCopyFeedback("Public profile link copied to clipboard.");
      setTimeout(() => {
        setCopied(false);
      }, 2500);
    } catch {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
      setCopied(false);
      setCopyFeedback("Clipboard blocked by browser — URL selected so you can copy it manually.");
    }
  }

  async function handleNativeShare() {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return;
    }
    try {
      await navigator.share({
        title: `${displayName} — BizNexpedia`,
        text: tagline?.trim() || `Explore ${displayName} on BizNexpedia.`,
        url: publicUrl,
      });
    } catch {
      // User cancelled or native share unavailable; keep dialog open as fallback.
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={buttonVariant}
        size={buttonSize}
        className={className}
        onClick={() => {
          setCopied(false);
          setCopyFeedback(null);
          setOpen(true);
        }}
      >
        <Share2 className="h-3.5 w-3.5" />
        {buttonLabel}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id={titleId}
                  className="font-serif text-lg font-bold text-navy-900"
                >
                  Share Published Profile
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Share this verified canonical BizNexpedia public entry.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close share dialog"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-3.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
              <MemberAvatar
                src={logoUrl}
                name={displayName}
                accountType={accountType}
                isPremiumActive={isPremiumActive}
                size="md"
                shape={accountType === "individual" ? "circle" : "rounded"}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif text-base font-bold text-navy-900">
                  {displayName}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {categoryName && (
                    <Badge variant="royal" className="text-[11px]">
                      {categoryName}
                    </Badge>
                  )}
                  {biznexId && (
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                      {biznexId}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <label
                htmlFor={`${titleId}-url`}
                className="block text-xs font-semibold uppercase tracking-wider text-slate-500"
              >
                Public Profile URL
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id={`${titleId}-url`}
                  ref={inputRef}
                  readOnly
                  value={publicUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="bg-slate-50 font-mono text-xs text-slate-700"
                />
                <Button
                  type="button"
                  variant={copied ? "royal" : "outline"}
                  size="sm"
                  onClick={handleCopyLink}
                  className="shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </Button>
              </div>
              {copyFeedback && (
                <p
                  role="status"
                  className={`text-xs ${
                    copied ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {copyFeedback}
                </p>
              )}
            </div>

            <div className="mt-5 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Share Via
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button asChild variant="outline" size="sm" className="justify-start">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    WhatsApp
                    <ExternalLink className="ml-auto h-3 w-3 text-slate-400" />
                  </a>
                </Button>

                <Button asChild variant="outline" size="sm" className="justify-start">
                  <a
                    href={linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-sky-700" />
                    LinkedIn
                    <ExternalLink className="ml-auto h-3 w-3 text-slate-400" />
                  </a>
                </Button>

                <Button asChild variant="outline" size="sm" className="justify-start">
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-blue-700" />
                    Facebook
                    <ExternalLink className="ml-auto h-3 w-3 text-slate-400" />
                  </a>
                </Button>

                {canNativeShare && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleNativeShare}
                    className="justify-start"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-navy-700" />
                    Device Share
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
