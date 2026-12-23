import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const {
  mockGetCurrentUserContext,
  mockCreateAdminClient,
  mockCreateClient,
  mockCheckRateLimit,
  mockLogAuditEvent,
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/articles",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

import { DELETE as articleDeleteHandler } from "@/app/api/articles/[slug]/route";
import { AuthorArticlesList } from "@/components/articles/author-articles-list";
import { DeleteArticleDialog } from "@/components/articles/delete-article-dialog";
import type { ArticleRecord, EditorialStatus, PublicationStatus } from "@/types/database";

const ARTICLE_UUID = "550e8400-e29b-41d4-a716-446655440100";
const AUTHOR_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";
const ADMIN_UUID = "99999999-9999-4999-8999-999999999999";

function makeArticle(overrides: Partial<ArticleRecord> = {}): ArticleRecord {
  return {
    id: ARTICLE_UUID,
    slug: "india-msme-export-playbook",
    title: "India MSME Export Playbook",
    subtitle: "Scaling manufacturing clusters globally",
    summary: "A practical analysis of India's MSME manufacturing clusters.",
    content_html: "<p>Complete article body content.</p>",
    cover_image_url: "https://cdn.example.com/article-media/cover.webp",
    og_image_url: "https://cdn.example.com/article-media/cover.webp",
    category_id: "cat-1",
    subcategory_id: null,
    author_id: AUTHOR_UUID,
    author_profile_id: null,
    references_json: [],
    estimated_reading_minutes: 4,
    editorial_status: "approved",
    publication_status: "published",
    is_featured: true,
    is_editors_pick: true,
    featured_rank: 1,
    scheduled_for: null,
    is_scheduled: false,
    last_editorial_action: "publish",
    published_at: "2026-12-20T10:00:00.000Z",
    published_by: ADMIN_UUID,
    rejected_reason: null,
    editor_notes: "",
    view_count: 142,
    rating_average: 4.8,
    rating_count: 10,
    review_count: 3,
    comment_count: 2,
    seo_title: "",
    seo_description: "",
    deleted_at: null,
    created_at: "2026-12-19T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

interface MockDbOptions {
  articleRow: {
    id: string;
    slug: string;
    title: string;
    author_id: string;
    editorial_status: EditorialStatus;
    publication_status: PublicationStatus;
    cover_image_url?: string | null;
    og_image_url?: string | null;
    deleted_at: string | null;
  } | null;
  mediaRows?: Array<{
    id: string;
    storage_bucket: string;
    storage_path: string;
    public_url: string;
  }>;
  otherActiveArticles?: Array<{
    id: string;
    cover_image_url?: string | null;
    og_image_url?: string | null;
    content_html?: string | null;
  }>;
  otherActiveMediaPaths?: Array<{ storage_path: string }>;
}

function createDeleteMockDb(options: MockDbOptions) {
  const storageRemovals: Array<{ bucket: string; paths: string[] }> = [];
  const articleUpdates: Array<Record<string, unknown>> = [];
  const mediaUpdates: Array<{ values: Record<string, unknown>; ids: string[] }> = [];
  const insertedEvents: Array<Record<string, unknown>> = [];
  const forbiddenTableDeletes: string[] = [];

  const db = {
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          storageRemovals.push({ bucket, paths });
          return { data: paths, error: null };
        },
      }),
    },
    from: (table: string) => {
      if (table === "articles") {
        return {
          select: (cols: string) => {
            if (cols.includes("editorial_status")) {
              return {
                eq: () => ({
                  is: () => ({
                    maybeSingle: async () => ({ data: options.articleRow, error: null }),
                  }),
                }),
              };
            }
            return {
              eq: () => ({
                neq: () => ({
                  is: async () => ({
                    data: options.otherActiveArticles ?? [],
                    error: null,
                  }),
                }),
              }),
            };
          },
          update: (values: Record<string, unknown>) => {
            articleUpdates.push(values);
            const execResult = {
              select: () => ({
                maybeSingle: async () => ({
                  data: options.articleRow
                    ? {
                        id: options.articleRow.id,
                        publication_status: values.publication_status,
                        deleted_at: values.deleted_at,
                      }
                    : null,
                  error: null,
                }),
              }),
            };
            const eqChain = {
              eq: () => execResult,
              ...execResult,
            };
            return {
              eq: () => ({
                is: () => eqChain,
              }),
            };
          },
          delete: () => {
            forbiddenTableDeletes.push(table);
            return { eq: async () => ({ error: null }) };
          },
        };
      }

      if (table === "article_media") {
        return {
          select: (cols: string) => {
            if (cols.includes("storage_bucket")) {
              return {
                eq: () => ({
                  eq: async () => ({ data: options.mediaRows ?? [], error: null }),
                }),
              };
            }
            return {
              eq: () => ({
                neq: () => ({
                  eq: async () => ({
                    data: options.otherActiveMediaPaths ?? [],
                    error: null,
                  }),
                }),
              }),
            };
          },
          update: (values: Record<string, unknown>) => ({
            in: async (_col: string, ids: string[]) => {
              mediaUpdates.push({ values, ids });
              return { error: null };
            },
          }),
          delete: () => {
            forbiddenTableDeletes.push(table);
            return { eq: async () => ({ error: null }) };
          },
        };
      }

      if (table === "article_events") {
        return {
          insert: async (payload: Record<string, unknown>) => {
            insertedEvents.push(payload);
            return { error: null };
          },
        };
      }

      return {
        delete: () => {
          forbiddenTableDeletes.push(table);
          return { eq: async () => ({ error: null }) };
        },
      };
    },
  };

  return {
    db,
    storageRemovals,
    articleUpdates,
    mediaUpdates,
    insertedEvents,
    forbiddenTableDeletes,
  };
}

function makeActorContext(userId: string, opts: { isAdmin?: boolean } = {}) {
  return {
    userId,
    email: opts.isAdmin ? "admin@biznexpedia.com" : "author@biznexpedia.com",
    roles: opts.isAdmin ? ["super_admin"] : ["contributor"],
    isAdmin: Boolean(opts.isAdmin),
    isSuperAdmin: Boolean(opts.isAdmin),
    isEditorialStaff: Boolean(opts.isAdmin),
    profile: null,
  };
}

describe("Author-Owned Article Deletion Security & UI Sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 14, retryAfterSeconds: 60 });
  });

  it("rejects unauthenticated requests, invalid IDs, missing articles, and non-owners", async () => {
    // 1. Unauthenticated -> 401
    mockGetCurrentUserContext.mockResolvedValueOnce(null);
    const unauthRes = await articleDeleteHandler(
      new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ slug: ARTICLE_UUID }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Invalid UUID -> 400
    const badIdRes = await articleDeleteHandler(
      new Request("http://localhost/api/articles/not-a-uuid", { method: "DELETE" }),
      { params: Promise.resolve({ slug: "not-a-uuid" }) }
    );
    expect(badIdRes.status).toBe(400);

    // 3. Non-existent or already archived -> 404
    mockGetCurrentUserContext.mockResolvedValueOnce(makeActorContext(AUTHOR_UUID));
    const missingMock = createDeleteMockDb({ articleRow: null });
    mockCreateAdminClient.mockReturnValueOnce(missingMock.db);
    const missingRes = await articleDeleteHandler(
      new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ slug: ARTICLE_UUID }) }
    );
    expect(missingRes.status).toBe(404);

    // 4. Non-owner author -> 403 Forbidden
    mockGetCurrentUserContext.mockResolvedValueOnce(makeActorContext(OTHER_UUID));
    const otherMock = createDeleteMockDb({
      articleRow: {
        id: ARTICLE_UUID,
        slug: "owners-article",
        title: "Owner Article",
        author_id: AUTHOR_UUID,
        editorial_status: "published" as EditorialStatus,
        publication_status: "published",
        deleted_at: null,
      },
    });
    mockCreateAdminClient.mockReturnValueOnce(otherMock.db);
    const forbiddenRes = await articleDeleteHandler(
      new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ slug: ARTICLE_UUID }) }
    );
    expect(forbiddenRes.status).toBe(403);
    expect(otherMock.articleUpdates).toHaveLength(0);
    expect(otherMock.storageRemovals).toHaveLength(0);
  });

  it("blocks authors from deleting suspended articles under moderation while preserving admin deletion", async () => {
    // 5a. Author cannot delete suspended article -> 409 Conflict
    mockGetCurrentUserContext.mockResolvedValueOnce(makeActorContext(AUTHOR_UUID));
    const authorSuspendedMock = createDeleteMockDb({
      articleRow: {
        id: ARTICLE_UUID,
        slug: "suspended-article",
        title: "Suspended Article",
        author_id: AUTHOR_UUID,
        editorial_status: "approved",
        publication_status: "suspended",
        deleted_at: null,
      },
    });
    mockCreateAdminClient.mockReturnValueOnce(authorSuspendedMock.db);
    const authorRes = await articleDeleteHandler(
      new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ slug: ARTICLE_UUID }) }
    );
    expect(authorRes.status).toBe(409);
    expect(authorSuspendedMock.articleUpdates).toHaveLength(0);

    // 5b. Admin can delete/archive suspended article -> 200 OK
    mockGetCurrentUserContext.mockResolvedValueOnce(
      makeActorContext(ADMIN_UUID, { isAdmin: true })
    );
    const adminSuspendedMock = createDeleteMockDb({
      articleRow: {
        id: ARTICLE_UUID,
        slug: "suspended-article",
        title: "Suspended Article",
        author_id: AUTHOR_UUID,
        editorial_status: "approved",
        publication_status: "suspended",
        deleted_at: null,
      },
    });
    mockCreateAdminClient.mockReturnValueOnce(adminSuspendedMock.db);
    const adminRes = await articleDeleteHandler(
      new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ slug: ARTICLE_UUID }) }
    );
    expect(adminRes.status).toBe(200);
    expect(adminSuspendedMock.articleUpdates[0]).toMatchObject({
      publication_status: "archived",
      is_featured: false,
      is_editors_pick: false,
    });
    expect(adminSuspendedMock.insertedEvents[0]?.note).toBe("Archived by administrator");
  });

  it("soft-archives draft, submitted, and published articles and cleans up only exclusive article-media images", async () => {
    for (const statuses of [
      { editorial_status: "draft" as EditorialStatus, publication_status: "unpublished" as PublicationStatus },
      { editorial_status: "submitted" as EditorialStatus, publication_status: "unpublished" as PublicationStatus },
      { editorial_status: "approved" as EditorialStatus, publication_status: "published" as PublicationStatus },
    ]) {
      mockGetCurrentUserContext.mockResolvedValueOnce(makeActorContext(AUTHOR_UUID));
      const exclusivePath = `${AUTHOR_UUID}/articles/exclusive-hero.webp`;
      const sharedPath = `${AUTHOR_UUID}/articles/shared-diagram.webp`;
      const sharedUrl = "https://cdn.example.com/article-media/shared-diagram.webp";
      const profileMediaPath = `${AUTHOR_UUID}/avatar/avatar.webp`;

      const mock = createDeleteMockDb({
        articleRow: {
          id: ARTICLE_UUID,
          slug: "india-msme-export-playbook",
          title: "India MSME Export Playbook",
          author_id: AUTHOR_UUID,
          editorial_status: statuses.editorial_status,
          publication_status: statuses.publication_status,
          cover_image_url: "https://cdn.example.com/article-media/exclusive-hero.webp",
          deleted_at: null,
        },
        mediaRows: [
          {
            id: "media-exclusive",
            storage_bucket: "article-media",
            storage_path: exclusivePath,
            public_url: "https://cdn.example.com/article-media/exclusive-hero.webp",
          },
          {
            id: "media-shared-other-article",
            storage_bucket: "article-media",
            storage_path: sharedPath,
            public_url: sharedUrl,
          },
          {
            id: "media-profile-unrelated",
            storage_bucket: "profile-media",
            storage_path: profileMediaPath,
            public_url: "https://cdn.example.com/profile-media/avatar.webp",
          },
        ],
        otherActiveArticles: [
          {
            id: "other-article-uuid",
            cover_image_url: sharedUrl,
          },
        ],
      });

      mockCreateAdminClient.mockReturnValueOnce(mock.db);

      const res = await articleDeleteHandler(
        new Request(`http://localhost/api/articles/${ARTICLE_UUID}`, { method: "DELETE" }),
        { params: Promise.resolve({ slug: ARTICLE_UUID }) }
      );
      const body = (await res.json()) as {
        ok: boolean;
        deletedId: string;
        cleanedMediaCount: number;
      };

      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.deletedId).toBe(ARTICLE_UUID);
      expect(body.cleanedMediaCount).toBe(1);

      // Soft archival preserves revisions, payments, and subscriptions; hides from public discovery
      expect(mock.articleUpdates).toHaveLength(1);
      expect(mock.articleUpdates[0]).toMatchObject({
        publication_status: "archived",
        is_featured: false,
        featured_rank: null,
        is_editors_pick: false,
        cover_image_url: "",
        og_image_url: "",
      });
      expect(typeof mock.articleUpdates[0]?.deleted_at).toBe("string");

      // Only exclusive article-media object deleted; shared and profile-media untouched
      expect(mock.storageRemovals).toEqual([
        { bucket: "article-media", paths: [exclusivePath] },
      ]);
      expect(mock.mediaUpdates).toHaveLength(1);
      expect(mock.mediaUpdates[0]?.values).toEqual({ is_deleted: true });
      expect(mock.mediaUpdates[0]?.ids).toContain("media-exclusive");
      expect(mock.mediaUpdates[0]?.ids).not.toContain("media-shared-other-article");

      // No hard deletes on articles, payments, subscriptions, or revisions
      expect(mock.forbiddenTableDeletes).toHaveLength(0);
      expect(mock.insertedEvents[0]?.event_type).toBe("archived");
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "author.article.deleted",
          entityType: "article",
          entityId: ARTICLE_UUID,
        })
      );
    }
  });

  it("renders Delete Article button only for owned articles and exposes clear modal UI controls", () => {
    const ownedArticle = makeArticle({ id: "art-owned", author_id: AUTHOR_UUID });
    const foreignArticle = makeArticle({
      id: "art-foreign",
      title: "Another Author Article",
      slug: "another-author-article",
      author_id: OTHER_UUID,
    });

    const html = renderToStaticMarkup(
      React.createElement(AuthorArticlesList, {
        initialArticles: [ownedArticle, foreignArticle],
        currentUserId: AUTHOR_UUID,
        isAdmin: false,
      })
    );

    expect(html).toContain("My Submitted &amp; Draft Articles (2)");
    expect(html).toContain(`Delete ${ownedArticle.title}`);
    expect(html).not.toContain(`Delete ${foreignArticle.title}`);

    // Admin sees Delete Article regardless of ownership
    const adminHtml = renderToStaticMarkup(
      React.createElement(AuthorArticlesList, {
        initialArticles: [foreignArticle],
        currentUserId: ADMIN_UUID,
        isAdmin: true,
      })
    );
    expect(adminHtml).toContain(`Delete ${foreignArticle.title}`);

    // Suspended article disables Delete Article trigger for author
    const suspendedHtml = renderToStaticMarkup(
      React.createElement(DeleteArticleDialog, {
        articleId: ARTICLE_UUID,
        title: "Suspended Draft",
        slug: "suspended-draft",
        editorialStatus: "approved",
        publicationStatus: "suspended",
      })
    );
    expect(suspendedHtml).toContain("disabled");
  });

  it("ensures public article discovery RPCs and workspace files preserve public exclusion and deletion wiring", () => {
    const rootDir = process.cwd();
    const expansionSql = fs.readFileSync(
      path.join(rootDir, "supabase/migrations/202612190002_articles_expansion.sql"),
      "utf8"
    );
    const articlesPage = fs.readFileSync(
      path.join(rootDir, "src/app/(contributor)/dashboard/articles/page.tsx"),
      "utf8"
    );
    const editorForm = fs.readFileSync(
      path.join(rootDir, "src/components/admin/articles/article-editor-form.tsx"),
      "utf8"
    );

    expect(expansionSql).toContain(
      "a.publication_status = 'published'::public.publication_status_type\n      AND a.deleted_at IS NULL"
    );
    expect(articlesPage).toContain("AuthorArticlesList");
    expect(editorForm).toContain("DeleteArticleDialog");
  });
});
