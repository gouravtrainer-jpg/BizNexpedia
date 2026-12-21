# BizNexpedia — Article & Knowledge Publishing Module Architecture (`ARTICLE_MODULE_ARCHITECTURE.md`)

## 1. Overview & Architectural Integration

The **Article & Knowledge Publishing Module** extends the existing BizNexpedia Next.js 15 App Router + Supabase PostgreSQL/Auth/Storage architecture as a cohesive, isolated domain inside the modular monolith. It preserves all existing Profile, Verification, Razorpay Billing, and Contributor modules with zero breaking changes.

### Core Access & Trust Boundaries

| Role / Actor | Public Reading (`/articles/**`) | Ratings, Reviews & Comments | Article Creation & Editing | Editorial Approval & Publishing | Moderation & Analytics |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Anonymous Visitor** | Read `published` articles, search, filter, share | Prompted to sign in (`next=/articles/[slug]`), no submit | Blocked (`401`) | Blocked (`401`) | Blocked (`401`) |
| **Free Authenticated User (`contributor`)** | Read `published` articles | Full access: 1–5★ rating, optional review, comment, reply, edit/delete own, report (no payment/profile needed) | Blocked unless listed in `article_authors` (`403`) | Blocked (`403`) | Blocked (`403`) |
| **Approved Author (`article_authors`)** | Read `published` articles | Full access | Create drafts, edit own `draft`/`changes_requested`, submit for review | Blocked (`403`) | Blocked (`403`) |
| **Editor (`editor`)** | Read `published` articles | Full access | Create drafts, edit articles, view previews | Start review, request changes, approve, reject | View article queues |
| **Admin / Super Admin (`admin` / `super_admin`)** | Read `published` articles | Full access | Full CRUD & rich media uploads | Publish, unpublish, feature, archive, restore | Moderate reviews/comments, manage categories/tags/authors, view analytics |

---

## 2. Route Architecture

### Public Articles Routes (`src/app/(public)/articles/`)
- `/articles` — Articles homepage: hero banner, search bar, featured articles, Editor's Picks, latest articles, popular articles, Popular Authors, trending topics, categories, tags, recommended reading, pagination, and env-gated Knowledge Digest newsletter signup.
- `/articles/[slug]` — Complete article reader: cover image, Table of Contents, sanitized rich-text body (headings, lists, quotes, links, tables, captioned figures), clickable author card, estimated reading time, references/external sources, related articles, social share controls, view tracker (with bot filtering), 1–5★ rating distribution & review panel (with self-rating guard), report article control, and threaded comments with `?intent=` login-return prompt for guests.
- `/articles/category/[slug]` — Category & subcategory filtered article archive with sorting & pagination.
- `/articles/author/[slug]` — Public author profile, credentials, bio, portfolio links, stats, and published articles archive.
- `/articles/search` — Full-text & facet search across title, summary, category, tags, and sorting (`recent`, `popular`, `top_rated`).

### Contributor / Author Workspace (`src/app/(contributor)/dashboard/articles/`)
- `/dashboard/articles` — Self-serve Author Application form (`author_applications`), Razorpay Author Media Subscription & Storage Allocation panel (`used MB / 500 MB`), author's articles list with Edit/View links & correction feedback, and article creation form.
- `/dashboard/articles/[id]/edit` — Draft & correction-requested article editor with `4s` autosave, photo caption/alt/sort manager, timeline, and revision restore.

### Admin Articles Management Routes (`src/app/(admin)/admin/articles/`)
- `/admin/articles` — Article Governance Dashboard & Filtered Queue (All, Drafts, Pending Review, Changes Requested, Scheduled, Published, Unpublished, Rejected) with keyword/category search.
- `/admin/articles/authors` — Admin-only Author Applications review (Approve, Request Info, Reject), Author suspension/restoration, media storage monitoring, and Reader Article Abuse Reports queue.
- `/admin/articles/new` — Create Article with rich-text formatting toolbar, cover uploader, category/tag selector, references manager, and SEO fields.
- `/admin/articles/[id]/edit` — Edit article, view revision history & editorial notes, preview, submit, approve/reject/request changes, publish/unpublish/feature/archive.
- `/admin/articles/[id]/preview` — Live editorial preview formatted identically to `/articles/[slug]` before publishing.
- `/admin/articles/comments` — Comment & report moderation queue (Approve, Hide, Reject, Delete).
- `/admin/articles/reviews` — Rating & written review moderation queue.
- `/admin/articles/categories` — Categories, Tags, Approved Authors, and Comment Moderation Policy (`immediate` vs `pre_moderated`) configuration.
- `/admin/articles/analytics` — Private admin-only article analytics (views, daily/monthly traffic, average reading time, top-read & most-discussed articles, average ratings).

*(Plus if `article_authors` is enabled, approved free authors may access `/dashboard/articles` inside the existing Contributor Portal to draft and submit articles for editorial approval without admin dashboard access.)*

---

## 3. API Endpoints (`src/app/api/articles/**` & `/api/admin/articles/**`)

- `GET /api/articles` — Public published article listing & search (uses safe `get_public_articles` RPC / published-only queries).
- `GET /api/articles/[slug]` — Public published article detail.
- `POST /api/articles/[slug]/view` — Bot-aware article view & reading-duration tracker.
- `GET/POST/DELETE /api/articles/[slug]/rating` — Authenticated free-user rating (`1..5`) + optional review (`UNIQUE(article_id, user_id)`).
- `GET/POST/PATCH/DELETE /api/articles/[slug]/comments` — Threaded comments (add, reply, edit own, delete own, rate-limited & XSS-sanitized).
- `POST /api/articles/comments/[commentId]/report` — Authenticated inappropriate comment reporting (`article_comment_reports`).
- `POST /api/articles/upload` — Restricted `article-media` image upload (JPEG/PNG/WebP `<= 5 MB`) strictly for editorial staff & approved authors.
- `GET/POST /api/admin/articles` & `GET/PATCH /api/admin/articles/[id]` — Staff/approved-author article draft creation and editing with revision snapshotting.
- `POST /api/admin/articles/[id]/action` — State-machine transitions (`submit`, `start_review`, `request_changes`, `approve`, `reject`, `publish`, `unpublish`, `archive`, `restore`, `toggle_featured`) with audit logging.
- `POST /api/admin/articles/comments/[id]` — Moderation actions (`approve`, `hide`, `reject`, `delete`, resolve reports).
- `POST /api/admin/articles/reviews/[id]` — Review moderation (`approve`, `hide`, `reject`, `delete`).
- `POST/DELETE /api/admin/articles/taxonomy` — Admin management of `article_categories`, `article_tags`, `article_authors`, and `article_module_config`.

---

## 4. Rich-Text Safety, XSS Prevention & SEO

- **Allowlist Sanitizer (`src/lib/articles/sanitize.ts`):** All rich-text HTML is sanitized both before storage and before rendering: only semantic tags (`h2`, `h3`, `h4`, `p`, `br`, `hr`, `strong`, `em`, `u`, `s`, `code`, `pre`, `blockquote`, `ul`, `ol`, `li`, `a`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `img`, `figure`, `figcaption`) are permitted; all `<script>`, `<style>`, `<iframe>`, `<svg>`, `on*=` attributes, and `javascript:`/`data:` URLs are stripped.
- **Plain-Text Escaping for Comments & Reviews:** Comments and written reviews are stored as plain sanitized text and rendered through React JSX text escaping.
- **SEO & Discovery:** Dynamic `generateMetadata`, OpenGraph `article` metadata, JSON-LD `Article` structured data (`<` escaped as `\u003c`), canonical URLs, and inclusion of published `/articles/[slug]` & `/articles/category/[slug]` entries in [sitemap.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/sitemap.ts).
