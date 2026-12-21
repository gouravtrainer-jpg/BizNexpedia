import type { EditorialStatus, PublicationStatus } from "@/types/database";

const ARTICLE_EDITORIAL_TRANSITIONS: Record<EditorialStatus, EditorialStatus[]> = {
  draft: ["submitted"],
  submitted: ["under_review", "changes_requested", "approved", "rejected"],
  under_review: ["changes_requested", "approved", "rejected"],
  changes_requested: ["submitted"],
  approved: ["under_review", "changes_requested"],
  rejected: ["changes_requested"],
};

const ARTICLE_PUBLICATION_TRANSITIONS: Record<PublicationStatus, PublicationStatus[]> = {
  unpublished: ["published", "suspended", "archived"],
  published: ["unpublished", "suspended", "archived"],
  suspended: ["unpublished", "published", "archived"],
  archived: ["unpublished"],
};

export function canTransitionArticleEditorial(
  from: EditorialStatus,
  to: EditorialStatus
): boolean {
  if (from === to) return false;
  return ARTICLE_EDITORIAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionArticlePublication(
  from: PublicationStatus,
  to: PublicationStatus,
  editorialStatus: EditorialStatus
): { allowed: boolean; reason?: string } {
  if (from === to) {
    return { allowed: false, reason: `Article is already ${to}.` };
  }
  if (!ARTICLE_PUBLICATION_TRANSITIONS[from]?.includes(to)) {
    return {
      allowed: false,
      reason: `Invalid article publication transition from ${from} to ${to}.`,
    };
  }
  if (to === "published" && editorialStatus !== "approved") {
    return {
      allowed: false,
      reason: "Article editorial status must be approved before publishing.",
    };
  }
  return { allowed: true };
}

export function slugifyArticleTitle(title: string, suffix?: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  const safeBase = base || "biznexpedia-article";
  return suffix ? `${safeBase}-${suffix}` : safeBase;
}
