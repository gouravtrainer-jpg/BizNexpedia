"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Eye,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DeleteArticleDialog } from "@/components/articles/delete-article-dialog";
import { EditorialStatusBadge, PublicationStatusBadge } from "@/components/shared/status-badges";
import { sanitizeArticleHtml } from "@/lib/articles/sanitize";
import type {
  ArticleCategory,
  ArticleMediaRecord,
  ArticleRecord,
  ArticleReference,
  ArticleTag,
} from "@/types/database";

interface ArticleEditorProps {
  categories: ArticleCategory[];
  tags: ArticleTag[];
  initialArticle?: ArticleRecord | null;
  initialTagIds?: string[];
  initialMedia?: ArticleMediaRecord[];
  isEditorialStaff: boolean;
  isAdmin: boolean;
  canSubmitArticle?: boolean;
  submitDenialReason?: string | null;
  canUploadMedia?: boolean;
  uploadDenialReason?: string | null;
  maxImagesPerArticle?: number;
  canDeleteArticle?: boolean;
  deleteRedirectHref?: string;
}

interface UploadQueueItem {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  role: "cover" | "inline";
  status: "uploading" | "done" | "error";
  error?: string;
}

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_SINGLE_IMAGE_BYTES = 5 * 1024 * 1024;

function escapeAttrText(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getMediaFileName(media: ArticleMediaRecord): string {
  const fromPath = media.storage_path?.split("/").pop();
  return media.alt_text?.trim() || fromPath || `image-${media.sort_order}`;
}

export function ArticleEditorForm({
  categories,
  tags,
  initialArticle,
  initialTagIds = [],
  initialMedia = [],
  isEditorialStaff,
  isAdmin,
  canSubmitArticle = true,
  submitDenialReason = null,
  canUploadMedia = true,
  uploadDenialReason = null,
  maxImagesPerArticle = 10,
  canDeleteArticle = false,
  deleteRedirectHref = "/dashboard/articles",
}: ArticleEditorProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cursorRef = useRef<{ start: number; end: number; hasSelection: boolean }>({
    start: 0,
    end: 0,
    hasSelection: false,
  });
  const uploadLockRef = useRef(false);
  const lastSavedSnapshotRef = useRef<string>("");

  const topCategories = categories.filter((c) => !c.parent_id);
  const [articleId, setArticleId] = useState<string | null>(initialArticle?.id ?? null);
  const [title, setTitle] = useState(initialArticle?.title ?? "");
  const [subtitle, setSubtitle] = useState(initialArticle?.subtitle ?? "");
  const [slug, setSlug] = useState(initialArticle?.slug ?? "");
  const [summary, setSummary] = useState(initialArticle?.summary ?? "");
  const [contentHtml, setContentHtml] = useState(
    initialArticle?.content_html ?? "<p>Write your authoritative BizNexpedia knowledge article here...</p>"
  );
  const [coverImageUrl, setCoverImageUrl] = useState(initialArticle?.cover_image_url ?? "");
  const [ogImageUrl, setOgImageUrl] = useState(initialArticle?.og_image_url ?? "");
  const [categoryId, setCategoryId] = useState<string>(
    initialArticle?.category_id ?? topCategories[0]?.id ?? categories[0]?.id ?? ""
  );
  const [subcategoryId, setSubcategoryId] = useState<string>(
    initialArticle?.subcategory_id ?? ""
  );
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(initialTagIds);
  const [references, setReferences] = useState<ArticleReference[]>(
    initialArticle?.references_json ?? []
  );
  const [mediaList, setMediaList] = useState<ArticleMediaRecord[]>(initialMedia);
  const [editorNotes, setEditorNotes] = useState(initialArticle?.editor_notes ?? "");
  const [seoTitle, setSeoTitle] = useState(initialArticle?.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(initialArticle?.seo_description ?? "");
  const [scheduledForInput, setScheduledForInput] = useState<string>(
    initialArticle?.scheduled_for ? initialArticle.scheduled_for.slice(0, 16) : ""
  );

  const [previewTab, setPreviewTab] = useState<"editor" | "preview">("editor");
  const [actionNote, setActionNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveStateLabel, setSaveStateLabel] = useState<string>(
    initialArticle ? "All changes saved" : "Unsaved new draft"
  );
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [savingMediaId, setSavingMediaId] = useState<string | null>(null);
  const [removingMediaId, setRemovingMediaId] = useState<string | null>(null);
  const [workflowBusy, setWorkflowBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const subcategories = categories.filter((c) => c.parent_id && c.parent_id === categoryId);
  const editorialStatus = initialArticle?.editorial_status ?? "draft";
  const publicationStatus = initialArticle?.publication_status ?? "unpublished";
  const canEditContent =
    isEditorialStaff ||
    !initialArticle ||
    editorialStatus === "draft" ||
    editorialStatus === "changes_requested";

  const serializedDraft = JSON.stringify({
    title,
    subtitle,
    slug,
    summary,
    contentHtml,
    coverImageUrl,
    ogImageUrl,
    categoryId,
    subcategoryId,
    selectedTagIds,
    references,
    seoTitle,
    seoDescription,
  });

  useEffect(() => {
    if (initialArticle && !lastSavedSnapshotRef.current) {
      lastSavedSnapshotRef.current = serializedDraft;
    }
  }, [initialArticle, serializedDraft]);

  const syncTextareaCursor = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    cursorRef.current = {
      start: el.selectionStart ?? contentHtml.length,
      end: el.selectionEnd ?? contentHtml.length,
      hasSelection: true,
    };
  }, [contentHtml.length]);

  function insertSnippet(snippet: string, feedbackMessage?: string) {
    const el = textareaRef.current;
    const useLiveEl = el && typeof document !== "undefined" && document.activeElement === el;
    const start = useLiveEl
      ? el.selectionStart ?? contentHtml.length
      : cursorRef.current.hasSelection
      ? Math.min(cursorRef.current.start, contentHtml.length)
      : contentHtml.length;
    const end = useLiveEl
      ? el.selectionEnd ?? start
      : cursorRef.current.hasSelection
      ? Math.min(cursorRef.current.end, contentHtml.length)
      : contentHtml.length;

    const selected = contentHtml.slice(start, end);
    const inserted = snippet.includes("{{SEL}}")
      ? snippet.replace("{{SEL}}", selected || "Text")
      : snippet;
    const next = contentHtml.slice(0, start) + inserted + contentHtml.slice(end);
    const nextCaret = start + inserted.length;

    setContentHtml(next);
    cursorRef.current = { start: nextCaret, end: nextCaret, hasSelection: true };
    if (previewTab !== "editor") {
      setPreviewTab("editor");
    }
    if (feedbackMessage) {
      setError(null);
      setSuccess(feedbackMessage);
    }

    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        const targetEl = textareaRef.current;
        if (!targetEl) return;
        try {
          targetEl.focus({ preventScroll: true });
          targetEl.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // ignore
        }
      });
    }
  }

  function insertMediaIntoBody(media: ArticleMediaRecord) {
    if (!canEditContent) {
      setError("This article is currently locked and cannot be edited.");
      return;
    }
    if (!media.public_url) {
      setError("Selected media is missing a valid URL.");
      return;
    }
    const safeUrl = escapeAttrText(media.public_url);
    const safeAlt = escapeAttrText(media.alt_text?.trim() || getMediaFileName(media));
    const safeCaption = media.caption?.trim() ? escapeHtmlText(media.caption.trim()) : "";
    const figureHtml = safeCaption
      ? `\n<figure><img src="${safeUrl}" alt="${safeAlt}" /><figcaption>${safeCaption}</figcaption></figure>\n`
      : `\n<figure><img src="${safeUrl}" alt="${safeAlt}" /></figure>\n`;

    insertSnippet(
      figureHtml,
      `Inserted "${getMediaFileName(media)}" into article content.`
    );
  }

  async function uploadSingleFile(
    file: File,
    role: "cover" | "inline",
    previousCoverUrl?: string
  ): Promise<{ ok: true; media?: ArticleMediaRecord; publicUrl: string } | { ok: false; error: string }> {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mediaRole", role);
    if (articleId) fd.append("articleId", articleId);

    const res = await fetch("/api/articles/upload", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data.error || `Failed to upload ${file.name}.` };
    }

    if (role === "cover" && previousCoverUrl) {
      const prevCoverMedia = mediaList.find((m) => m.public_url === previousCoverUrl);
      if (prevCoverMedia) {
        await fetch(`/api/articles/upload?mediaId=${encodeURIComponent(prevCoverMedia.id)}`, {
          method: "DELETE",
        }).catch(() => {});
        setMediaList((prev) => prev.filter((m) => m.id !== prevCoverMedia.id));
      }
    }

    const uploadedMedia = data.media as ArticleMediaRecord | undefined;
    if (uploadedMedia) {
      setMediaList((prev) =>
        [...prev, uploadedMedia].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      );
    }

    return { ok: true, media: uploadedMedia, publicUrl: data.publicUrl as string };
  }

  async function uploadMultipleFiles(
    fileListInput: FileList | File[] | null | undefined,
    role: "cover" | "inline",
    options?: { insertIntoBodyOnSuccess?: boolean }
  ) {
    const files = fileListInput ? Array.from(fileListInput) : [];
    if (files.length === 0) return;

    if (!canUploadMedia) {
      setError(
        uploadDenialReason ||
          "Approved author privileges and an active Premium plan are required before uploading article images."
      );
      return;
    }

    if (uploadLockRef.current) {
      setError("An image upload batch is already in progress. Wait a moment before starting another.");
      return;
    }

    const remainingCapacity = Math.max(0, maxImagesPerArticle - mediaList.length);
    if (role !== "cover" && remainingCapacity <= 0) {
      setError(`Maximum ${maxImagesPerArticle} images reached for this article. Remove an image to upload more.`);
      return;
    }

    uploadLockRef.current = true;
    setError(null);
    setSuccess(null);
    if (role === "cover") setUploadingCover(true);
    else if (options?.insertIntoBodyOnSuccess) setUploadingInline(true);
    setUploadingBatch(true);

    const queueItems: UploadQueueItem[] = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      name: file.name,
      sizeBytes: file.size,
      role,
      status: "uploading",
    }));
    setUploadQueue(queueItems);

    let slotsLeft = role === "cover" ? Math.max(1, remainingCapacity) : remainingCapacity;
    let successCount = 0;
    let failCount = 0;
    const insertedSnippets: string[] = [];

    try {
      for (const item of queueItems) {
        if (!ALLOWED_IMAGE_TYPES.has(item.file.type)) {
          failCount++;
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", error: `Unsupported file type (${item.file.type || "unknown"}). Use PNG, JPEG, or WebP.` }
                : q
            )
          );
          continue;
        }
        if (item.file.size <= 0 || item.file.size > MAX_SINGLE_IMAGE_BYTES) {
          failCount++;
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", error: "Image must be smaller than 5 MB." }
                : q
            )
          );
          continue;
        }
        if (slotsLeft <= 0) {
          failCount++;
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", error: `Skipped: ${maxImagesPerArticle}-image article limit reached.` }
                : q
            )
          );
          continue;
        }

        const prevCover = role === "cover" ? coverImageUrl : undefined;
        const result = await uploadSingleFile(item.file, role, prevCover);
        if (!result.ok) {
          failCount++;
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: "error", error: result.error } : q
            )
          );
          continue;
        }

        successCount++;
        if (role === "cover") {
          setCoverImageUrl(result.publicUrl);
        } else {
          slotsLeft--;
          if (options?.insertIntoBodyOnSuccess) {
            const safeUrl = escapeAttrText(result.publicUrl);
            const safeAlt = escapeAttrText(item.file.name);
            insertedSnippets.push(
              `\n<figure><img src="${safeUrl}" alt="${safeAlt}" /></figure>\n`
            );
          }
        }

        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: "done" } : q))
        );
      }

      if (insertedSnippets.length > 0) {
        insertSnippet(insertedSnippets.join(""));
      }

      if (successCount > 0 && failCount === 0) {
        setSuccess(
          role === "cover"
            ? "Cover image updated."
            : options?.insertIntoBodyOnSuccess
            ? `Uploaded and inserted ${successCount} image(s) into article body.`
            : `Uploaded ${successCount} image(s) to Attached Images.`
        );
      } else if (successCount > 0 && failCount > 0) {
        setError(`${successCount} uploaded, ${failCount} failed. Check the upload queue to retry.`);
      } else if (failCount > 0) {
        setError(`Failed to upload ${failCount} image(s). See details in the upload queue below.`);
      }
    } catch {
      setError("Network error while uploading article images.");
    } finally {
      uploadLockRef.current = false;
      setUploadingCover(false);
      setUploadingInline(false);
      setUploadingBatch(false);
    }
  }

  async function retryQueueItem(itemId: string) {
    const target = uploadQueue.find((q) => q.id === itemId);
    if (!target || uploadLockRef.current) return;
    if (target.role !== "cover" && mediaList.length >= maxImagesPerArticle) {
      setError(`Maximum ${maxImagesPerArticle} images reached for this article.`);
      return;
    }

    uploadLockRef.current = true;
    setError(null);
    setUploadQueue((prev) =>
      prev.map((q) => (q.id === itemId ? { ...q, status: "uploading", error: undefined } : q))
    );
    try {
      const result = await uploadSingleFile(
        target.file,
        target.role,
        target.role === "cover" ? coverImageUrl : undefined
      );
      if (!result.ok) {
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.id === itemId ? { ...q, status: "error", error: result.error } : q
          )
        );
        return;
      }
      if (target.role === "cover") setCoverImageUrl(result.publicUrl);
      setUploadQueue((prev) =>
        prev.map((q) => (q.id === itemId ? { ...q, status: "done" } : q))
      );
      setSuccess(`Retried and uploaded "${target.name}".`);
    } finally {
      uploadLockRef.current = false;
    }
  }

  async function updateMediaMeta(
    media: ArticleMediaRecord,
    overrides?: { mediaRole?: "cover" | "inline"; sortOrder?: number }
  ) {
    setError(null);
    setSavingMediaId(media.id);
    try {
      const nextRole = overrides?.mediaRole ?? media.media_role;
      const nextOrder = overrides?.sortOrder ?? Math.max(1, Number(media.sort_order) || 1);
      const res = await fetch("/api/articles/upload", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaId: media.id,
          altText: media.alt_text,
          caption: media.caption,
          sortOrder: nextOrder,
          mediaRole: nextRole,
          ...(articleId ? { articleId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to update image metadata.");
        return;
      }
      const updatedRow = (data.media as ArticleMediaRecord) ?? {
        ...media,
        media_role: nextRole,
        sort_order: nextOrder,
      };
      setMediaList((prev) =>
        prev
          .map((item) => (item.id === media.id ? updatedRow : item))
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      );
      setSuccess(`Saved metadata for "${getMediaFileName(updatedRow)}".`);
    } finally {
      setSavingMediaId(null);
    }
  }

  async function setMediaAsCover(media: ArticleMediaRecord) {
    setError(null);
    setSavingMediaId(media.id);
    try {
      // Demote any previous cover item to inline first cleanly
      const prevCovers = mediaList.filter(
        (item) => item.id !== media.id && item.media_role === "cover"
      );
      for (const prev of prevCovers) {
        await fetch("/api/articles/upload", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mediaId: prev.id,
            altText: prev.alt_text,
            caption: prev.caption,
            sortOrder: Math.max(1, prev.sort_order || 1),
            mediaRole: "inline",
          }),
        }).catch(() => {});
      }

      const res = await fetch("/api/articles/upload", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaId: media.id,
          altText: media.alt_text,
          caption: media.caption,
          sortOrder: Math.max(1, media.sort_order || 1),
          mediaRole: "cover",
          ...(articleId ? { articleId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to set cover image.");
        return;
      }

      const updatedCover = (data.media as ArticleMediaRecord) ?? {
        ...media,
        media_role: "cover" as const,
      };
      setMediaList((prev) =>
        prev.map((item) => {
          if (item.id === media.id) return updatedCover;
          if (item.media_role === "cover") return { ...item, media_role: "inline" as const };
          return item;
        })
      );
      setCoverImageUrl(media.public_url);
      setSuccess(`Set "${getMediaFileName(media)}" as article cover image.`);
    } finally {
      setSavingMediaId(null);
    }
  }

  async function removeArticleMedia(mediaId: string) {
    setError(null);
    setRemovingMediaId(mediaId);
    try {
      const removed = mediaList.find((m) => m.id === mediaId);
      const res = await fetch(`/api/articles/upload?mediaId=${encodeURIComponent(mediaId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Could not remove image.");
        return;
      }
      setMediaList((prev) => prev.filter((m) => m.id !== mediaId));
      if (removed?.public_url) {
        if (removed.public_url === coverImageUrl) {
          setCoverImageUrl("");
        }
        const escapedUrl = escapeRegExp(removed.public_url);
        const figureRe = new RegExp(
          `\\s*<figure>(?:(?!<\\/figure>)[\\s\\S])*?${escapedUrl}(?:(?!<\\/figure>)[\\s\\S])*?<\\/figure>\\s*`,
          "g"
        );
        const imgRe = new RegExp(`\\s*<img[^>]*src=["']${escapedUrl}["'][^>]*\\/?>\\s*`, "g");
        setContentHtml((prev) => prev.replace(figureRe, "\n").replace(imgRe, ""));
      }
      setSuccess("Article image deleted and storage quota freed.");
    } finally {
      setRemovingMediaId(null);
    }
  }

  const saveArticle = useCallback(
    async (isAutosave = false): Promise<string | null> => {
      if (title.trim().length < 5) {
        if (!isAutosave) setError("Article title must be at least 5 characters.");
        return null;
      }
      setSaving(true);
      setSaveStateLabel(isAutosave ? "Autosaving..." : "Saving draft...");
      if (!isAutosave) {
        setError(null);
        setSuccess(null);
      }
      try {
        const endpoint = articleId ? `/api/admin/articles/${articleId}` : "/api/admin/articles";
        const method = articleId ? "PATCH" : "POST";
        const res = await fetch(endpoint, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            subtitle,
            slug,
            summary,
            contentHtml,
            coverImageUrl,
            ogImageUrl,
            categoryId: categoryId || null,
            subcategoryId: subcategoryId || null,
            tagIds: selectedTagIds,
            references,
            mediaIds: mediaList.map((m) => m.id),
            editorNotes,
            seoTitle,
            seoDescription,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (!isAutosave) setError(data.error || "Failed to save article.");
          setSaveStateLabel("Save failed");
          return null;
        }

        const saved = data.article as ArticleRecord;
        if (Array.isArray(data.media) && data.media.length > 0) {
          setMediaList(data.media as ArticleMediaRecord[]);
        }
        lastSavedSnapshotRef.current = serializedDraft;
        const timeStr = new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        });
        setSaveStateLabel(`Saved at ${timeStr} IST`);
        if (!articleId && saved.id) {
          setArticleId(saved.id);
          setSlug(saved.slug);
          if (isEditorialStaff) {
            window.history.replaceState(null, "", `/admin/articles/${saved.id}/edit`);
          } else {
            window.history.replaceState(null, "", `/dashboard/articles/${saved.id}/edit`);
          }
        }
        if (!isAutosave) {
          setSuccess("Article draft saved successfully.");
          router.refresh();
        }
        return saved.id;
      } catch {
        if (!isAutosave) setError("Failed to save article.");
        setSaveStateLabel("Save failed");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [
      articleId,
      title,
      subtitle,
      slug,
      summary,
      contentHtml,
      coverImageUrl,
      ogImageUrl,
      categoryId,
      subcategoryId,
      selectedTagIds,
      references,
      mediaList,
      editorNotes,
      seoTitle,
      seoDescription,
      serializedDraft,
      isEditorialStaff,
      router,
    ]
  );

  // Debounced autosave (4s) once an article exists and user edits content
  useEffect(() => {
    if (!canEditContent || !articleId || !lastSavedSnapshotRef.current) return;
    if (serializedDraft === lastSavedSnapshotRef.current) return;
    setSaveStateLabel("Unsaved changes");
    const timer = setTimeout(() => {
      void saveArticle(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [articleId, canEditContent, serializedDraft, saveArticle]);

  async function triggerWorkflow(action: string, extra?: Record<string, unknown>) {
    setError(null);
    setSuccess(null);
    let targetId = articleId;
    if (!targetId) {
      targetId = await saveArticle();
      if (!targetId) return;
    }
    setWorkflowBusy(action);
    try {
      const res = await fetch(`/api/admin/articles/${targetId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: actionNote || undefined, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Workflow action '${action}' failed.`);
        return;
      }
      setSuccess(`Article updated (${action.replace(/_/g, " ")}).`);
      setActionNote("");
      router.refresh();
    } finally {
      setWorkflowBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {initialArticle ? "Edit Article" : "Create New Article"}
            </h1>
            {initialArticle && (
              <>
                <EditorialStatusBadge status={editorialStatus} />
                <PublicationStatusBadge status={publicationStatus} />
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Independent workflow: Draft → Submitted → Under Review → Approved → Published ·{" "}
            <span className="font-medium text-royal-600">{saveStateLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {articleId && initialArticle && canDeleteArticle && (
            <DeleteArticleDialog
              articleId={articleId}
              title={initialArticle.title}
              slug={initialArticle.slug}
              editorialStatus={editorialStatus}
              publicationStatus={initialArticle.publication_status}
              redirectHref={deleteRedirectHref}
            />
          )}
          {articleId && isEditorialStaff && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/articles/${articleId}/preview`}>
                <Eye className="h-4 w-4" /> Preview
              </Link>
            </Button>
          )}
          {canEditContent && (
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void saveArticle(false)}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Draft
            </Button>
          )}
          {(editorialStatus === "draft" || editorialStatus === "changes_requested") && (
            <Button
              type="button"
              variant="royal"
              size="sm"
              disabled={Boolean(workflowBusy) || !canSubmitArticle}
              title={
                !canSubmitArticle
                  ? submitDenialReason ||
                    "Upgrade to Individual Premium (₹299/year) to submit drafts for editorial review."
                  : undefined
              }
              onClick={() => void triggerWorkflow("submit")}
            >
              <Send className="h-4 w-4" />{" "}
              {editorialStatus === "changes_requested" ? "Resubmit for Review" : "Submit for Review"}
            </Button>
          )}
        </div>
      </div>

      {!canSubmitArticle && (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold">Draft-Only Mode (Individual Free)</p>
            <p className="mt-0.5 text-xs text-amber-800">
              {submitDenialReason ||
                "Individual Free accounts can create and save drafts. Upgrade to Individual Premium (₹299/year) to submit articles for editorial review."}
            </p>
          </div>
          <Button asChild size="sm" variant="royal" className="shrink-0">
            <Link href="/dashboard/billing">Upgrade to Submit</Link>
          </Button>
        </div>
      )}

      {editorialStatus === "changes_requested" && initialArticle?.editor_notes && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Corrections Requested by Editorial Review</p>
            <p className="mt-1">{initialArticle.editor_notes}</p>
          </div>
        </div>
      )}

      {editorialStatus === "rejected" && initialArticle?.rejected_reason && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">Submission Declined</p>
          <p className="mt-1">{initialArticle.rejected_reason}</p>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {success}
        </div>
      )}

      {/* Editorial & Publishing Controls (Staff / Admin) */}
      {articleId && isEditorialStaff && (
        <Card className="border-gold-200 bg-gold-50/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-navy-900">
              Editorial Review & Publication Controls
            </CardTitle>
            <CardDescription>
              Editors can review/approve/request changes; Administrators control live publication and featuring.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder="Reviewer feedback, correction note, or rejection reason..."
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("start_review")}>
                Start Review
              </Button>
              <Button size="sm" variant="outline" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("request_changes")}>
                Request Changes
              </Button>
              <Button size="sm" variant="royal" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("approve")}>
                Approve Article
              </Button>
              <Button size="sm" variant="destructive" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("reject")}>
                Reject
              </Button>
              {isAdmin && (
                <>
                  {publicationStatus !== "published" ? (
                    <Button size="sm" variant="gold" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("publish")}>
                      Publish Live
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={Boolean(workflowBusy)} onClick={() => void triggerWorkflow("unpublish")}>
                      Unpublish
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(workflowBusy)}
                    onClick={() =>
                      void triggerWorkflow("toggle_featured", {
                        isFeatured: !initialArticle?.is_featured,
                        featuredRank: !initialArticle?.is_featured ? 1 : null,
                      })
                    }
                  >
                    <Sparkles className="h-3.5 w-3.5 text-gold-600" />
                    {initialArticle?.is_featured ? "Remove Featured" : "Mark Featured"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(workflowBusy)}
                    onClick={() =>
                      void triggerWorkflow("toggle_editors_pick", {
                        isEditorsPick: !initialArticle?.is_editors_pick,
                      })
                    }
                  >
                    <Award className="h-3.5 w-3.5 text-royal-600" />
                    {initialArticle?.is_editors_pick ? "Remove Editor's Pick" : "Editor's Pick"}
                  </Button>
                </>
              )}
            </div>
            {isAdmin && editorialStatus === "approved" && publicationStatus !== "published" && (
              <div className="flex flex-wrap items-center gap-2 border-t border-gold-200 pt-3">
                <CalendarClock className="h-4 w-4 text-navy-700" />
                <Input
                  type="datetime-local"
                  value={scheduledForInput}
                  onChange={(e) => setScheduledForInput(e.target.value)}
                  className="max-w-xs bg-white text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!scheduledForInput || Boolean(workflowBusy)}
                  onClick={() =>
                    void triggerWorkflow("schedule", {
                      scheduledFor: new Date(scheduledForInput).toISOString(),
                    })
                  }
                >
                  Schedule Publication
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Core Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>Article Metadata & Taxonomy</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Article Title *</Label>
              <Input
                disabled={!canEditContent}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., How India's MSME Manufacturing Clusters Are Scaling Exports"
              />
            </div>
            <div className="space-y-1.5">
              <Label>URL Slug</Label>
              <Input
                disabled={!canEditContent}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="auto-generated-from-title"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Subtitle</Label>
              <Input
                disabled={!canEditContent}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Optional subtitle displayed beneath headline"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <select
                disabled={!canEditContent}
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId("");
                }}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="">Uncategorized</option>
                {(topCategories.length > 0 ? topCategories : categories).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {subcategories.length > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Subcategory</Label>
                <select
                  disabled={!canEditContent}
                  value={subcategoryId}
                  onChange={(e) => setSubcategoryId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                >
                  <option value="">None (Main Category Only)</option>
                  {subcategories.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Short Summary / Standfirst</Label>
            <Textarea
              disabled={!canEditContent}
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Concise editorial summary for article cards and SEO snippets."
            />
          </div>

          {/* Cover Image & Attached Media */}
          <div className="space-y-4 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label>
                  Cover Image &amp; Article Photo Manager ({mediaList.length} / {maxImagesPerArticle}{" "}
                  images)
                </Label>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Remaining capacity: {Math.max(0, maxImagesPerArticle - mediaList.length)} image
                  {Math.max(0, maxImagesPerArticle - mediaList.length) === 1 ? "" : "s"} · PNG, JPEG,
                  WebP up to 5 MB each
                </p>
              </div>
              {!canUploadMedia ? (
                <span className="text-xs font-medium text-amber-700">
                  {uploadDenialReason ||
                    "Approved author privileges and an active Premium plan are required to upload photos."}
                </span>
              ) : (
                canEditContent && (
                  <label
                    className={`inline-flex items-center gap-1.5 rounded-md border border-royal-300 bg-royal-50 px-3 py-2 text-xs font-semibold text-royal-800 hover:bg-royal-100 ${
                      uploadingBatch || mediaList.length >= maxImagesPerArticle
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer"
                    }`}
                  >
                    {uploadingBatch ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Upload Multiple Images
                    <input
                      type="file"
                      multiple
                      disabled={uploadingBatch || mediaList.length >= maxImagesPerArticle}
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files ? Array.from(e.target.files) : [];
                        e.currentTarget.value = "";
                        void uploadMultipleFiles(selected, "inline");
                      }}
                    />
                  </label>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                disabled={!canEditContent}
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                placeholder="Cover banner URL or upload cover image..."
                className="min-w-[200px] flex-1"
              />
              {canEditContent && canUploadMedia && (
                <label
                  className={`inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-navy-800 hover:bg-slate-100 ${
                    uploadingCover || uploadingBatch
                      ? "cursor-not-allowed opacity-60"
                      : "cursor-pointer"
                  }`}
                >
                  {uploadingCover ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  Upload Cover
                  <input
                    type="file"
                    disabled={uploadingCover || uploadingBatch}
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const selected = e.target.files?.[0] ? [e.target.files[0]] : [];
                      e.currentTarget.value = "";
                      void uploadMultipleFiles(selected, "cover");
                    }}
                  />
                </label>
              )}
              {canEditContent && coverImageUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const matching = mediaList.find((m) => m.public_url === coverImageUrl);
                    if (matching) {
                      void removeArticleMedia(matching.id);
                    } else {
                      setCoverImageUrl("");
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  Remove Cover
                </Button>
              )}
            </div>

            {coverImageUrl && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverImageUrl}
                  alt="Article cover preview"
                  className="max-h-56 w-full object-cover"
                />
              </div>
            )}

            {uploadQueue.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-navy-900">Upload Progress</span>
                  {!uploadingBatch && (
                    <button
                      type="button"
                      onClick={() => setUploadQueue([])}
                      className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>
                {uploadQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-navy-900">
                        {item.name}{" "}
                        <span className="font-normal text-slate-500">
                          ({Math.max(1, Math.round(item.sizeBytes / 1024))} KB · {item.role})
                        </span>
                      </p>
                      {item.error && <p className="text-[11px] text-red-600">{item.error}</p>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {item.status === "uploading" && (
                        <span className="inline-flex items-center gap-1 text-royal-700">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="font-semibold text-emerald-700">Uploaded</span>
                      )}
                      {item.status === "error" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void retryQueueItem(item.id)}
                          >
                            <RefreshCw className="h-3 w-3" /> Retry
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-slate-500"
                            onClick={() =>
                              setUploadQueue((prev) => prev.filter((q) => q.id !== item.id))
                            }
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {mediaList.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold text-navy-900">
                  Attached Images ({mediaList.length})
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {mediaList.map((m, idx) => {
                    const isCurrentCover = m.public_url === coverImageUrl;
                    return (
                      <div
                        key={m.id}
                        className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-start gap-3">
                          <a
                            href={m.public_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Preview full image"
                            className="shrink-0 overflow-hidden rounded border border-slate-200 bg-white"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={m.public_url}
                              alt={m.alt_text || "Media thumbnail"}
                              className="h-16 w-24 object-cover"
                            />
                          </a>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-navy-900">
                              {getMediaFileName(m)}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                              <span className="rounded bg-white px-1.5 py-0.5 font-medium capitalize border border-slate-200">
                                {m.media_role}
                              </span>
                              <span>#{m.sort_order}</span>
                              <span>{Math.max(1, Math.round(m.file_size_bytes / 1024))} KB</span>
                              {isCurrentCover && (
                                <span className="rounded bg-gold-100 px-1.5 py-0.5 font-semibold text-navy-900">
                                  Active Cover
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <a
                              href={m.public_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 items-center rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-100"
                              title="Open full preview"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            {canEditContent && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={removingMediaId === m.id}
                                onClick={() => void removeArticleMedia(m.id)}
                                className="h-7 px-2 text-red-600"
                                title="Delete image permanently"
                              >
                                {removingMediaId === m.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="grid gap-1.5">
                          <Input
                            disabled={!canEditContent}
                            value={m.alt_text}
                            placeholder="Alt text / filename label"
                            className="h-8 bg-white text-xs"
                            onChange={(e) => {
                              const next = [...mediaList];
                              next[idx] = { ...next[idx], alt_text: e.target.value };
                              setMediaList(next);
                            }}
                          />
                          <Input
                            disabled={!canEditContent}
                            value={m.caption}
                            placeholder="Image caption"
                            className="h-8 bg-white text-xs"
                            onChange={(e) => {
                              const next = [...mediaList];
                              next[idx] = { ...next[idx], caption: e.target.value };
                              setMediaList(next);
                            }}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Input
                              disabled={!canEditContent}
                              type="number"
                              min={1}
                              max={500}
                              value={m.sort_order}
                              aria-label="Image order"
                              className="h-7 w-16 bg-white text-xs"
                              onChange={(e) => {
                                const next = [...mediaList];
                                next[idx] = {
                                  ...next[idx],
                                  sort_order: Math.max(1, Number(e.target.value) || 1),
                                };
                                setMediaList(next);
                              }}
                            />
                            <select
                              disabled={!canEditContent}
                              value={m.media_role}
                              aria-label="Image role"
                              onChange={(e) => {
                                const next = [...mediaList];
                                next[idx] = {
                                  ...next[idx],
                                  media_role: e.target.value === "cover" ? "cover" : "inline",
                                };
                                setMediaList(next);
                              }}
                              className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
                            >
                              <option value="inline">inline</option>
                              <option value="cover">cover</option>
                            </select>
                            {canEditContent && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={savingMediaId === m.id}
                                className="h-7 text-xs"
                                onClick={() => void updateMediaMeta(m)}
                              >
                                {savingMediaId === m.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : null}
                                Save Meta
                              </Button>
                            )}
                            {canEditContent && !isCurrentCover && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={savingMediaId === m.id}
                                className="h-7 text-xs"
                                onClick={() => void setMediaAsCover(m)}
                              >
                                Set as Cover
                              </Button>
                            )}
                            {canEditContent && (
                              <Button
                                type="button"
                                size="sm"
                                variant="royal"
                                className="h-7 text-xs"
                                onClick={() => insertMediaIntoBody(m)}
                              >
                                <ImagePlus className="h-3 w-3" /> Insert
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Topic Tags */}
          {tags.length > 0 && (
            <div className="space-y-2">
              <Label>Topic Tags</Label>
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => {
                  const selected = selectedTagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!canEditContent}
                      onClick={() =>
                        setSelectedTagIds((prev) =>
                          prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        selected
                          ? "bg-royal-600 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      #{t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rich-Text Content Editor */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <CardTitle>Article Rich-Text Body</CardTitle>
            <CardDescription>
              Supports headings, lists, blockquotes, links, tables, and images (strictly sanitized server-side).
            </CardDescription>
          </div>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setPreviewTab("editor")}
              className={`rounded px-3 py-1 font-medium ${previewTab === "editor" ? "bg-white shadow-sm" : "text-slate-600"}`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab("preview")}
              className={`rounded px-3 py-1 font-medium ${previewTab === "preview" ? "bg-white shadow-sm" : "text-slate-600"}`}
            >
              Sanitized Preview
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {previewTab === "editor" ? (
            <>
              {canEditContent && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  {[
                    { label: "H2", snippet: "\n<h2>{{SEL}}</h2>\n" },
                    { label: "H3", snippet: "\n<h3>{{SEL}}</h3>\n" },
                    { label: "Bold", snippet: "<strong>{{SEL}}</strong>" },
                    { label: "Italic", snippet: "<em>{{SEL}}</em>" },
                    { label: "Paragraph", snippet: "\n<p>{{SEL}}</p>\n" },
                    { label: "Bullets", snippet: "\n<ul>\n  <li>First point</li>\n  <li>Second point</li>\n</ul>\n" },
                    { label: "Numbered", snippet: "\n<ol>\n  <li>Step one</li>\n  <li>Step two</li>\n</ol>\n" },
                    { label: "Quote", snippet: "\n<blockquote>{{SEL}}</blockquote>\n" },
                    { label: "Link", snippet: '<a href="https://example.in">{{SEL}}</a>' },
                    {
                      label: "Table",
                      snippet:
                        "\n<table>\n  <thead><tr><th>Column A</th><th>Column B</th></tr></thead>\n  <tbody><tr><td>Value 1</td><td>Value 2</td></tr></tbody>\n</table>\n",
                    },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => insertSnippet(btn.snippet)}
                      className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-navy-800 hover:bg-slate-100"
                    >
                      {btn.label}
                    </button>
                  ))}

                  {canUploadMedia ? (
                    <label
                      className={`ml-auto inline-flex items-center gap-1 rounded border border-royal-200 bg-royal-50 px-2.5 py-1 text-xs font-medium text-royal-700 hover:bg-royal-100 ${
                        uploadingInline || uploadingBatch || mediaList.length >= maxImagesPerArticle
                          ? "cursor-not-allowed opacity-60"
                          : "cursor-pointer"
                      }`}
                    >
                      {uploadingInline ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Insert Image
                      <input
                        type="file"
                        multiple
                        disabled={
                          uploadingInline ||
                          uploadingBatch ||
                          mediaList.length >= maxImagesPerArticle
                        }
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const selected = e.target.files ? Array.from(e.target.files) : [];
                          e.currentTarget.value = "";
                          void uploadMultipleFiles(selected, "inline", {
                            insertIntoBodyOnSuccess: true,
                          });
                        }}
                      />
                    </label>
                  ) : (
                    <span className="ml-auto text-[11px] font-medium text-amber-700">
                      Photo upload locked (Author approval &amp; Media Plan required)
                    </span>
                  )}
                </div>
              )}

              <Textarea
                ref={textareaRef}
                disabled={!canEditContent}
                rows={16}
                value={contentHtml}
                onChange={(e) => {
                  setContentHtml(e.target.value);
                  syncTextareaCursor();
                }}
                onClick={syncTextareaCursor}
                onKeyUp={syncTextareaCursor}
                onSelect={syncTextareaCursor}
                onBlur={syncTextareaCursor}
                className="font-mono text-xs leading-relaxed"
              />
            </>
          ) : (
            <div
              className="min-h-[280px] rounded-xl border border-slate-200 bg-white p-6 text-base leading-relaxed text-slate-800 [&_blockquote]:border-l-4 [&_blockquote]:border-gold-400 [&_blockquote]:pl-4 [&_blockquote]:italic [&_figcaption]:mt-1.5 [&_figcaption]:text-center [&_figcaption]:text-xs [&_figcaption]:text-slate-500 [&_figure]:my-4 [&_h2]:mt-6 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-4 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-bold [&_img]:mx-auto [&_img]:block [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_li]:ml-5 [&_ol]:list-decimal [&_table]:w-full [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:bg-slate-100 [&_th]:p-2 [&_ul]:list-disc"
              dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(contentHtml) }}
            />
          )}
        </CardContent>
      </Card>

      {/* References & Sources */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>References & External Sources</CardTitle>
            <CardDescription>Cite authoritative reports, official gazettes, or academic papers.</CardDescription>
          </div>
          {canEditContent && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReferences((prev) => [...prev, { title: "", publisher: "", url: "" }])}
            >
              <Plus className="h-4 w-4" /> Add Reference
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {references.length === 0 ? (
            <p className="text-xs text-slate-500">No references attached yet.</p>
          ) : (
            references.map((ref, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-4">
                <Input
                  placeholder="Source Title *"
                  value={ref.title}
                  onChange={(e) => {
                    const next = [...references];
                    next[idx] = { ...next[idx], title: e.target.value };
                    setReferences(next);
                  }}
                />
                <Input
                  placeholder="Publisher / Institution"
                  value={ref.publisher ?? ""}
                  onChange={(e) => {
                    const next = [...references];
                    next[idx] = { ...next[idx], publisher: e.target.value };
                    setReferences(next);
                  }}
                />
                <Input
                  placeholder="https://source-url"
                  value={ref.url ?? ""}
                  onChange={(e) => {
                    const next = [...references];
                    next[idx] = { ...next[idx], url: e.target.value };
                    setReferences(next);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setReferences((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-red-600"
                >
                  <Trash2 className="h-4 w-4" /> Remove
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* SEO & Internal Notes */}
      <Card>
        <CardHeader>
          <CardTitle>SEO & Internal Notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>SEO Title</Label>
              <Input disabled={!canEditContent} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>SEO Description</Label>
              <Input disabled={!canEditContent} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Social Sharing (OpenGraph) Image URL (Optional)</Label>
            <Input
              disabled={!canEditContent}
              value={ogImageUrl}
              onChange={(e) => setOgImageUrl(e.target.value)}
              placeholder="Defaults to Cover Image URL if blank"
            />
          </div>

          {isEditorialStaff && (
            <div className="space-y-1.5">
              <Label>Private Editorial Notes (Never shown publicly)</Label>
              <Textarea rows={2} value={editorNotes} onChange={(e) => setEditorNotes(e.target.value)} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
