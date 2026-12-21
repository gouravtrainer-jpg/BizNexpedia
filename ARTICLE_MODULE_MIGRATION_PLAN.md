# BizNexpedia — Article Module Forward Migration & Rollback Plan (`ARTICLE_MODULE_MIGRATION_PLAN.md`)

**Target Forward Migration:** `supabase/migrations/202612190002_articles_expansion.sql`  
**Prerequisite Migrations (Already in Chain):**
1. `202612170001_initial_schema.sql`
2. `202612170002_rls_and_storage.sql`
3. `202612170003_postgres_optimizations.sql`
4. `202612180001_articles_module.sql`
5. `202612190001_staging_security_remediation.sql`
6. **`202612190002_articles_expansion.sql`** *(New Phase 4 migration)*

> **Execution Boundary:** Do NOT apply this migration to production (`kgqkvetdhtvlkvktdind`) directly. Validate completely on an isolated staging Supabase project first.

---

## 1. Compatibility & Non-Destructive Guarantees
- Zero `DROP TABLE`, `TRUNCATE`, or destructive `ALTER COLUMN` operations.
- Preserves all 12 existing tables from `202612180001_articles_module.sql`, all profile `payments`/`subscriptions` records, and all existing `article_categories` / `articles`.
- Existing `article_authors` rows receive safe default `status = 'approved'` and deterministic non-null `slug` values (`COALESCE(..., 'author') || '-' || LEFT(id::TEXT, 6)`).
- Extends `get_public_articles` and `get_public_article_by_slug` using `CREATE OR REPLACE FUNCTION` with identical `RETURNS TABLE` column signatures (adding `slug`, `is_editors_pick`, `subcategory`, and `og_image_url` inside existing `JSONB` payloads).

---

## 2. Schema Objects Created / Updated by `202612190002_articles_expansion.sql`
1. **Alterations:**
   - `public.article_categories`: `+ parent_id`, `+ is_featured`, `idx_article_categories_parent`, +13 seeded India knowledge categories (`ON CONFLICT DO NOTHING`).
   - `public.articles`: `+ subcategory_id`, `+ og_image_url`, `+ scheduled_for`, `+ is_scheduled`, `+ is_editors_pick`, `+ last_editorial_action`, partial indexes `idx_articles_scheduled` & `idx_articles_editors_pick`.
   - `public.article_authors`: `+ slug` (`idx_article_authors_slug`), `+ status`, `+ writing_interests`, `+ areas_of_expertise`, `+ portfolio_urls`, `+ admin_notes`, `+ suspended_reason`, `+ suspended_at`.
2. **New Tables (all RLS enabled + least-privilege `GRANT`/`REVOKE`):**
   - `public.author_applications`
   - `public.article_payments`
   - `public.article_subscriptions` (`idx_article_subscriptions_unique_payment`)
   - `public.article_media` (`idx_article_media_author_active`, `idx_article_media_article_active`)
   - `public.article_reports`
3. **Security & Transactional Functions (`SECURITY DEFINER`, `SET search_path = ''`):**
   - Updated `is_approved_article_author()`, `guard_article_privileged_columns()`
   - Updated `process_razorpay_payment_captured()`, `process_razorpay_payment_failed()`, `process_razorpay_payment_refunded()` (handles both `payments` and `article_payments` atomically)
   - Added `reserve_article_media_slot()` (`pg_advisory_xact_lock`, `service_role`-only), `has_article_upload_entitlement()`, `get_popular_article_authors()`, `get_public_author_profile()`, `get_public_articles_by_author()`, `prevent_self_article_rating()` triggers.
   - Updated Storage `"Authorized authors upload article-media"` policy requiring `has_article_upload_entitlement()`.

---

## 3. Staging Application & Verification Steps
1. Link CLI or open Staging SQL Editor on isolated staging project (never production).
2. Take pre-migration staging snapshot/backup.
3. Apply `202612190002_articles_expansion.sql` after confirming `202612180001` and `202612190001` are applied.
4. Run read-only SQL verification:
   ```sql
   SELECT table_name
   FROM information_schema.tables
   WHERE table_schema = 'public'
     AND table_name IN (
       'author_applications', 'article_payments', 'article_subscriptions',
       'article_media', 'article_reports'
     );

   SELECT proname, prosecdef, proconfig,
          has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN (
       'reserve_article_media_slot', 'has_article_upload_entitlement',
       'get_public_author_profile', 'get_popular_article_authors'
     );
   ```

---

## 4. Rollback & Contingency Recovery
- Because new columns are nullable or defaulted and new tables are strictly additive, existing application binaries remain operational even during staggered rollout (except `process_razorpay_payment_*` changes, which remain backward-compatible with all `profile` orders!).
- If rollback of `202612190002` is ever required before production use: restore from the pre-migration snapshot taken prior to applying `202612190002`, OR roll back Vercel deployment while leaving additive tables dormant without deleting existing `articles` or `article_authors` rows.
