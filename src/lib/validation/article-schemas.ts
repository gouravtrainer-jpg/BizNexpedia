import { z } from "zod";

const safeHttpUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http(s) URL" }
  )
  .optional()
  .or(z.literal(""));

export const articleReferenceSchema = z.object({
  title: z.string().trim().min(2, "Reference title is required").max(220),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((val) => {
      if (!val) return true;
      try {
        const p = new URL(val);
        return p.protocol === "http:" || p.protocol === "https:";
      } catch {
        return false;
      }
    }, "Reference URL must be http(s)")
    .optional()
    .default(""),
  publisher: z.string().trim().max(160).optional().default(""),
});

export const articleUpsertSchema = z.object({
  title: z.string().trim().min(5, "Article title must be at least 5 characters").max(220),
  subtitle: z.string().trim().max(320).optional().default(""),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]*$/, "Slug may contain lowercase letters, numbers, and hyphens")
    .max(180)
    .optional()
    .default(""),
  summary: z.string().trim().max(600).optional().default(""),
  contentHtml: z.string().trim().max(250000).default(""),
  coverImageUrl: safeHttpUrl.default(""),
  ogImageUrl: safeHttpUrl.default(""),
  categoryId: z.string().uuid("Select a valid article category").nullable().optional(),
  subcategoryId: z.string().uuid("Select a valid subcategory").nullable().optional(),
  tagIds: z.array(z.string().uuid()).max(15).optional().default([]),
  references: z.array(articleReferenceSchema).max(30).optional().default([]),
  editorNotes: z.string().trim().max(3000).optional().default(""),
  seoTitle: z.string().trim().max(140).optional().default(""),
  seoDescription: z.string().trim().max(260).optional().default(""),
  mediaIds: z.array(z.string().uuid()).max(20).optional().default([]),
  isScheduled: z.boolean().optional(),
  scheduledFor: z.string().datetime({ offset: true }).nullable().optional(),
});

export const articleWorkflowActionSchema = z.object({
  action: z.enum([
    "submit",
    "start_review",
    "request_changes",
    "approve",
    "reject",
    "publish",
    "schedule",
    "unpublish",
    "suspend",
    "archive",
    "restore",
    "toggle_featured",
    "toggle_editors_pick",
  ]),
  note: z.string().trim().max(2000).optional(),
  isFeatured: z.boolean().optional(),
  isEditorsPick: z.boolean().optional(),
  featuredRank: z.number().int().min(1).max(999).nullable().optional(),
  scheduledFor: z.string().datetime({ offset: true }).nullable().optional(),
});

export const authorApplicationSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  writingInterests: z.string().trim().min(10, "Describe your writing interests").max(1000),
  areasOfExpertise: z.string().trim().min(5, "List your areas of expertise").max(600),
  shortBio: z.string().trim().min(20, "Provide a short author bio (min 20 characters)").max(2000),
  portfolioLinks: z
    .array(
      z
        .string()
        .trim()
        .max(500)
        .refine((val) => {
          try {
            const p = new URL(val);
            return p.protocol === "http:" || p.protocol === "https:";
          } catch {
            return false;
          }
        }, "Portfolio link must be a valid http(s) URL")
    )
    .max(6)
    .optional()
    .default([]),
});

export const adminAuthorActionSchema = z.object({
  action: z.enum(["approve", "reject", "request_more_info", "suspend", "restore"]),
  note: z.string().trim().max(1500).optional().default(""),
});

export const articleReportSchema = z.object({
  reason: z.enum(["misinformation", "plagiarism", "spam", "harassment", "other"]),
  details: z.string().trim().max(1000).optional().default(""),
});

export const articleMediaUpdateSchema = z.object({
  mediaId: z.string().uuid(),
  altText: z.string().trim().max(220).optional().default(""),
  caption: z.string().trim().max(320).optional().default(""),
  sortOrder: z.number().int().min(1).max(500).optional(),
  mediaRole: z.enum(["cover", "inline"]).optional(),
  articleId: z.string().uuid().nullable().optional(),
});

export const articleMonetizationSchema = z.object({
  authorPlanEnabled: z.boolean(),
  authorPlanAmountPaise: z.number().int().min(0).max(50_000_000),
  authorPlanValidityDays: z.number().int().min(1).max(3650),
  gracePeriodDays: z.number().int().min(0).max(90),
  maxImagesPerArticle: z.number().int().min(1).max(50),
  maxImageSizeBytes: z.number().int().min(102_400).max(20_971_520),
  maxAuthorStorageBytes: z.number().int().min(1_048_576).max(10_737_418_240),
  requirePaidForAuthorUploads: z.boolean(),
});

export const articleRatingReviewSchema = z.object({
  rating: z.number().int().min(1, "Select 1 to 5 stars").max(5),
  title: z.string().trim().max(140).optional().default(""),
  body: z.string().trim().max(2500).optional().default(""),
});

export const articleCommentCreateSchema = z.object({
  body: z
    .string()
    .trim()
    .min(2, "Comment must be at least 2 characters")
    .max(2000, "Comment cannot exceed 2000 characters"),
  parentId: z.string().uuid().nullable().optional().default(null),
});

export const articleCommentEditSchema = z.object({
  commentId: z.string().uuid(),
  body: z
    .string()
    .trim()
    .min(2, "Comment must be at least 2 characters")
    .max(2000, "Comment cannot exceed 2000 characters"),
});

export const articleCommentReportSchema = z.object({
  reason: z.enum(["spam", "harassment", "misinformation", "off_topic", "other"]),
  details: z.string().trim().max(1000).optional().default(""),
});

export const articleModerationActionSchema = z.object({
  action: z.enum(["approve", "hide", "reject", "delete"]),
  moderationNote: z.string().trim().max(1000).optional().default(""),
});
