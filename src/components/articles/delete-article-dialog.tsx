"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EditorialStatus, PublicationStatus } from "@/types/database";

export interface DeleteArticleDialogProps {
  articleId: string;
  title: string;
  slug: string;
  editorialStatus: EditorialStatus;
  publicationStatus: PublicationStatus;
  buttonLabel?: string;
  buttonSize?: "sm" | "default";
  buttonClassName?: string;
  redirectHref?: string;
  onDeleted?: (articleId: string, title: string) => void;
}

export function DeleteArticleDialog({
  articleId,
  title,
  slug,
  editorialStatus,
  publicationStatus,
  buttonLabel = "Delete Article",
  buttonSize = "sm",
  buttonClassName,
  redirectHref,
  onDeleted,
}: DeleteArticleDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();

  const isSuspended = publicationStatus === "suspended";

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleting, open]);

  async function handleConfirmDelete() {
    if (deleting || isSuspended) return;
    setError(null);
    setDeleting(true);

    try {
      const res = await fetch(`/api/articles/${articleId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to delete this article right now.");
        return;
      }

      setOpen(false);
      onDeleted?.(articleId, title);
      if (redirectHref) {
        router.push(redirectHref);
      }
      router.refresh();
    } catch {
      setError("Network error while deleting article. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={buttonSize}
        disabled={isSuspended}
        title={
          isSuspended
            ? "Suspended articles under moderation cannot be deleted by authors"
            : `Delete ${title}`
        }
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={
          buttonClassName ||
          "border-red-200 text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
        }
      >
        <Trash2 className="h-3.5 w-3.5" />
        {buttonLabel}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) {
              setOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="font-serif text-lg font-bold text-navy-900"
                  >
                    Delete Article
                  </h2>
                  <p className="mt-0.5 truncate text-xs font-medium text-navy-800">
                    {title}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                    /{slug} · ID: {articleId}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close delete confirmation"
                disabled={deleting}
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <p>
                Deleting <strong>{title}</strong> will permanently remove it from your{" "}
                <strong>Articles Workspace</strong> and make it no longer publicly accessible.
              </p>

              {(editorialStatus === "approved" ||
                publicationStatus === "published") && (
                <p className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                  This article is currently{" "}
                  <span className="font-semibold">
                    {publicationStatus === "published" ? "Published Live" : "Approved"}
                  </span>
                  . Confirming deletion will immediately unpublish it and remove it from public reading and discovery sections.
                </p>
              )}

              <p className="rounded-md bg-slate-50 p-2.5 text-slate-600">
                Your author profile, subscription entitlements, payment records, and editorial history remain intact.
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700"
              >
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleting}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={deleting || isSuspended}
                onClick={handleConfirmDelete}
                className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Article
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
