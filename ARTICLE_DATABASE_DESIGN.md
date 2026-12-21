# BizNexpedia — Article Module Database Design (`ARTICLE_DATABASE_DESIGN.md`)

**Migration Files:**
- [202612180001_articles_module.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612180001_articles_module.sql)
- [202612190002_articles_expansion.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190002_articles_expansion.sql) *(Forward expansion)*
**Design Principles:** Strict isolation from `public.profiles`, `public.reviews`, `public.payments`, and `public.subscriptions`; UUID primary keys; foreign-key integrity; independent `editorial_status` and `publication_status` dimensions; PostgreSQL RLS + least-privilege `GRANT`/`REVOKE`; fixed `search_path = ''` on all functions.

---

## 1. Entity Overview

| Table | Purpose | Key Constraints & Relationships |
| :--- | :--- | :--- |
| `article_categories` | Knowledge topic categories & subcategories (`parent_id`) | `slug UNIQUE`, `parent_id`, `is_active`, `is_featured`, `sort_order` |
| `article_tags` | Topic tags for discovery & trending topics | `slug UNIQUE`, `name` |
| `article_authors` | Editorial & approved external author profiles | `user_id UNIQUE REFERENCES user_profiles(id)`, `slug UNIQUE`, `status`, `is_approved_author`, `approved_by` |
| `author_applications` | User author registration & editorial approval workflow | `user_id`, unique partial index on `status IN ('pending', 'more_info_required')`, `reviewer_id` |
| `articles` | Core articles with rich HTML, references, scheduling, OG image, SEO & aggregates | `slug UNIQUE`, `category_id`, `subcategory_id`, `author_id`, `editorial_status`, `publication_status`, `scheduled_for`, `is_editors_pick`, `search_vector` (`tsvector`) |
| `article_media` | Cover & inline media ledger for quota & ownership tracking | `article_id`, `uploaded_by`, `media_role`, `storage_path UNIQUE`, `file_size_bytes`, `sort_order`, `is_deleted` |
| `article_payments` | Razorpay payment orders & signatures for Author Media plans | `user_id`, `razorpay_order_id UNIQUE`, `razorpay_payment_id UNIQUE`, `status` |
| `article_subscriptions` | Paid Author Media entitlements & storage quota tracking | `user_id`, `payment_id UNIQUE WHERE NOT NULL`, `storage_quota_bytes` (`500 MB`), `max_images_per_article` (`10`), `ends_at` |
| `article_tag_relations` | Many-to-many join between `articles` & `article_tags` | Composite PK `(article_id, tag_id)` |
| `article_revisions` | Immutable snapshot history per save/submit/publish/restore | `UNIQUE(article_id, revision_number)` |
| `article_events` | Workflow history timeline (created, submitted, resubmitted, approved, published, rejected, restored) | `article_id`, `actor_id`, `event_type`, `from_status`, `to_status` |
| `article_views` | Individual reader view logs with optional reading-time seconds | `article_id`, `viewer_hash`, `is_bot`, `read_duration_seconds` |
| `article_ratings` | 1–5★ user rating per article (authors blocked from self-rating) | **`UNIQUE(article_id, user_id)`**, `rating CHECK (1..5)`, `trg_prevent_self_article_rating` |
| `article_reviews` | Optional written review linked to user + article | **`UNIQUE(article_id, user_id)`**, moderation `status`, `trg_prevent_self_article_review` |
| `article_comments` | Threaded discussions (`parent_id` self-FK) + moderation | `status` (`pending`, `approved`, `hidden`, `rejected`), `moderated_by`, `is_deleted` |
| `article_comment_reports` | Abuse/spam reports on comments | `UNIQUE(comment_id, reporter_user_id)`, `reason`, `status` |
| `article_reports` | Reader abuse/misinformation reports on published articles | `UNIQUE(article_id, reporter_user_id)`, `reason`, `status` |

Plus seeded configuration keys `'article_module_config'` and `'article_monetization_config'` in `public.admin_settings`, and Storage bucket `article-media` (`public = true`, 5 MiB, `image/jpeg`, `image/png`, `image/webp`) protected by `has_article_upload_entitlement()`.

---

## 2. Independent Workflow Statuses

- **`editorial_status` (`editorial_status_type`):** `draft` -> `submitted` -> `under_review` -> `approved` (with `changes_requested` and `rejected`).
- **`publication_status` (`publication_status_type`):** `unpublished` <-> `published` (with `suspended` and `archived`), guarded by DB check constraint `chk_article_published_requires_approved` (`publication_status <> 'published' OR (editorial_status = 'approved' AND deleted_at IS NULL)`).

---

## 3. Security & RLS Summary

1. **Public (`anon` / `authenticated`):**
   - Can read `articles` **only** via `is_published_article()` / RLS `publication_status = 'published' AND deleted_at IS NULL` and via public discovery RPCs (`get_public_articles`, `get_public_article_by_slug`) that exclude internal moderation notes (`rejected_reason`, `editor_notes`).
   - Can read `approved` `article_reviews` and `approved` non-deleted `article_comments`, **without** exposing `moderated_by`, `moderation_note`, or private `article_views` analytics.
2. **Authenticated Free Users:**
   - Can upsert/delete their own `article_ratings` (`user_id = auth.uid()`) on published articles.
   - Can insert/edit/delete their own `article_reviews` (`user_id = auth.uid()`, edits reset or preserve moderation boundaries; cannot set `moderated_by` or moderation status directly).
   - Can insert/reply/edit/soft-delete their own `article_comments` (`user_id = auth.uid()`), and report comments in `article_comment_reports`.
3. **Editorial Staff & Approved Authors:**
   - `is_approved_article_author()` (`when allow_approved_authors = true`) can manage only their own `draft` / `changes_requested` articles (`INSERT`/`UPDATE`) and cannot set `editorial_status = 'approved'` or `publication_status = 'published'`.
   - `is_editorial_staff()` (`editor`, `admin`, `super_admin`) can review/approve/edit; `is_admin()` (`admin`, `super_admin`) publishes/unpublishes/moderates comments & reviews/views analytics.
