# BizNexpedia — Production Article Module Integration Plan

**Target Supabase Project Ref:** `kgqkvetdhtvlkvktdind`  
**Target Supabase URL:** `https://kgqkvetdhtvlkvktdind.supabase.co`  
**Execution State:** **PRE-EXECUTION INSPECTION & PLAN COMPLETE — STOPPED AT TASK 4 APPROVAL GATE**  
**Backup Status:** Intentionally deferred by project owner (Free plan — no PITR / automated snapshot safety net).

---

## 1. Task 2 Verification — Active Supabase Connection & Migration History

### 1.1 Connected Project Verification (`supabase.get_project_url`)
- Observed `get_project_url`: `{"url":"https://kgqkvetdhtvlkvktdind.supabase.co"}`
- Confirmed Project Reference: **`kgqkvetdhtvlkvktdind`** (matches production target).

### 1.2 Live Migration History vs. Local Migration Files (`supabase.list_migrations`)

| Applied Version (Live) | Name (Live) | Local File Counterpart | Status on `kgqkvetdhtvlkvktdind` | Action |
|---|---|---|---|---|
| `20261216233556` | `initial_schema` | `202612170001_initial_schema.sql` | **APPLIED** | **DO NOT RE-RUN** |
| `20261216233646` | `rls_and_storage` | `202612170002_rls_and_storage.sql` | **APPLIED** | **DO NOT RE-RUN** |
| `20261216233714` | `postgres_optimizations` | `202612170003_postgres_optimizations.sql` | **APPLIED** | **DO NOT RE-RUN** |
| `—` | `—` | `supabase/seed.sql` | **DATA PRESENT** (`categories=5`, `category_fields=27`, `admin_settings=3`) | **DO NOT RE-RUN** |
| **PENDING** | **PENDING** | `202612180001_articles_module.sql` | **NOT APPLIED** | **Apply #1** |
| **PENDING** | **PENDING** | `202612190001_staging_security_remediation.sql` | **NOT APPLIED** | **Apply #2** |
| **PENDING** | **PENDING** | `202612190002_articles_expansion.sql` | **NOT APPLIED** | **Apply #3** |

---

## 2. Task 1 & Task 3 — Migration Inspection & Exact Database Changes

### 2.1 Strict Execution Sequence
1. **`supabase/migrations/202612180001_articles_module.sql`** (`name: "articles_module"`)
2. **`supabase/migrations/202612190001_staging_security_remediation.sql`** (`name: "staging_security_remediation"`)
3. **`supabase/migrations/202612190002_articles_expansion.sql`** (`name: "articles_expansion"`)

Why this exact order is mandatory:
- `202612180001` creates the core `article_*` tables, `guard_article_privileged_columns()`, and public RPC signatures.
- `202612190001` adds `payment_webhook_events` retry states (`processing_status`, `attempt_count`, `last_attempted_at`), `rate_limit_buckets` + `consume_rate_limit`, base `process_razorpay_payment_*` RPCs, and repairs the live `verification_documents` `F-03` INSERT policy bug (`vr.profile_id = vr.profile_id`).
- `202612190002` depends on **both** `202612180001` (extends `article_categories`, `articles`, `article_authors`, `guard_article_privileged_columns()`, `article-media` policies) and `202612190001` (replaces `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, and `process_razorpay_payment_refunded` with dual profile + article settlement).

### 2.2 Statements Modifying Existing Live Objects
Only additive / non-destructive changes affect existing objects:
1. **`public.verification_documents` (RLS INSERT policy via `202612190001`):** Replaces `"Users insert own verification docs"` to fix `vr.profile_id = vr.profile_id` -> `vr.profile_id = public.verification_documents.profile_id` + storage path & active profile checks. Zero data modified.
2. **`public.payment_webhook_events` (`202612190001`):** Adds columns `processing_status`, `attempt_count`, `last_attempted_at`, check constraints, partial failed index, and safe backfill (table currently has `0` live rows).
3. **`public.admin_settings` (`202612180001` & `202612190002`):** Inserts `'article_module_config'` and `'article_monetization_config'` using `ON CONFLICT (setting_key) DO NOTHING` (existing `platform_defaults`, `pricing_config`, `subscription_rules` remain untouched).
4. **`storage.buckets` & `storage.objects` policies (`202612180001` & `202612190002`):** Creates new public bucket `article-media` (`5 MiB`, `image/jpeg`, `image/png`, `image/webp`) and scoped `article-media` RLS policies (`has_article_upload_entitlement()`, editorial management). Existing `profile-media` and `verification-documents` buckets, objects (`1`), and policies remain untouched.

### 2.3 New Tables & Isolated Billing Architecture

#### Core Article Tables (`202612180001`, 12 Tables — All RLS Enabled)
- `public.article_categories`, `public.article_tags`, `public.article_authors`, `public.articles`
- `public.article_tag_relations`, `public.article_revisions`, `public.article_events`, `public.article_views`
- `public.article_ratings`, `public.article_reviews`, `public.article_comments`, `public.article_comment_reports`

#### Author Expansion, Billing, Media & Security Tables (`202612190001` & `202612190002`, 6 Tables — All RLS Enabled)
- `public.rate_limit_buckets` (`F-02` distributed rate limiter, `service_role` only via `consume_rate_limit`)
- `public.author_applications` (application submission + approval/more-info/rejection workflow)
- `public.article_payments` (isolated Razorpay orders/payments referencing `public.user_profiles(id)`)
- `public.article_subscriptions` (isolated paid author entitlements: `500 MB` quota, `10` images/article, `5 MB` max image)
- `public.article_media` (ownership + active quota ledger updated atomically via `reserve_article_media_slot`)
- `public.article_reports` (reader abuse reporting for published articles)

### 2.4 Existing Tables & Records Remaining Completely Untouched (No Schema or Row Changes)
All core profile, user, submission, payment, verification, review, notification, and audit tables preserve `100%` of existing data (`user_profiles = 1`, `user_roles = 1`, `categories = 5`, `category_fields = 27`, `profiles = 2`, `profile_field_values = 4`, `profile_media = 1`, `profile_revisions = 2`, `submissions = 2`, `submission_events = 2`, `admin_settings = 3`, plus all empty tables and `profile-media` / `verification-documents` buckets).

### 2.5 Idempotency & Failure Implications
- Every `CREATE TABLE`, `ALTER TABLE ... ADD COLUMN`, and `CREATE INDEX` uses `IF NOT EXISTS`.
- Every function uses `CREATE OR REPLACE FUNCTION` with `SET search_path = ''` and explicit `REVOKE`/`GRANT` permissions.
- Every trigger/policy drop uses `IF EXISTS` before recreation; seed inserts use `ON CONFLICT DO NOTHING` (except `storage.buckets` `article-media` `ON CONFLICT (id) DO UPDATE`).
- Each `apply_migration` call executes as a single Postgres transaction: if a migration fails mid-statement, Postgres rolls back that migration cleanly without leaving half-applied DDL.

---

## 3. Risks & Recovery Limitations (Task 4 Required Disclosure)

1. **No Backup / No PITR Recovery Point (Deferred by Owner):** Project `kgqkvetdhtvlkvktdind` is on the Supabase **Free plan** (no Point-in-Time Recovery) and manual `pg_dump` / CLI backup was intentionally deferred. If an unexpected application bug or unwanted record mutation occurs after migration, there is **no automated point-in-time snapshot** to roll back to — recovery would require manual compensating SQL.
2. **Irreversible Notice During Normal Operation:** Although these 3 migrations are purely additive (`0` `DROP TABLE`, `0` `TRUNCATE`, `0` `DROP COLUMN`, `0` `DROP SCHEMA`), rolling back committed `202612180001`/`202612190001`/`202612190002` afterward would require dropping the newly created `article_*` / `author_applications` / `rate_limit_buckets` tables manually.
3. **Auth / App Runtime Env Gaps in `.env.local` (Unresolved Blockers for Task 5 App Checks):**
   - `SUPABASE_SERVICE_ROLE_KEY` is empty (`0` chars) — required locally by admin moderation routes, `/api/articles/upload`, `/api/verification`, `/api/webhooks/razorpay`, and `consume_rate_limit`.
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`, and `RESEND_API_KEY` are empty (`0` chars). Live payments remain disabled; Razorpay Test Mode (`rzp_test_*`) keys are needed to run live checkout/webhook integration tests after DB migration.

---

## 4. Task 5 — Post-Migration Validation Plan & Queries

Once explicit approval is granted and the 3 migrations complete, execute strictly read-only verification checks:

### 4.1 Read-Only Database Checks (`supabase.execute_sql`)
1. **Migration Ledger Check:** Confirm `articles_module`, `staging_security_remediation`, and `articles_expansion` are recorded in `supabase_migrations.schema_migrations` alongside the 3 core migrations (`6` total).
2. **Core Data Preservation Check:**
   ```sql
   SELECT
     (SELECT COUNT(*) FROM public.user_profiles) AS user_profiles,
     (SELECT COUNT(*) FROM public.user_roles) AS user_roles,
     (SELECT COUNT(*) FROM public.categories) AS categories,
     (SELECT COUNT(*) FROM public.category_fields) AS category_fields,
     (SELECT COUNT(*) FROM public.profiles) AS profiles,
     (SELECT COUNT(*) FROM public.profile_field_values) AS profile_field_values,
     (SELECT COUNT(*) FROM public.profile_media) AS profile_media,
     (SELECT COUNT(*) FROM public.submissions) AS submissions,
     (SELECT COUNT(*) FROM public.admin_settings) AS admin_settings,
     (SELECT COUNT(*) FROM storage.objects WHERE bucket_id = 'profile-media') AS profile_media_objects;
   ```
   *(Expected: `1, 1, 5, 27, 2, 4, 1, 2, 5, 1` — unchanged core counts + 2 new article settings).*
3. **Full Article, Security & Storage Object Check:** Run the queries in [STAGING_ARTICLE_VERIFICATION.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/STAGING_ARTICLE_VERIFICATION.sql) verifying:
   - All `18` newly added tables (`article_*`, `author_applications`, `rate_limit_buckets`) + `23` core tables (`41` total public tables) have `rowsecurity = true`.
   - `storage.buckets` contains `article-media`, `profile-media`, and `verification-documents`.
   - `F-03` policy `"Users insert own verification docs"` contains `vr.profile_id = verification_documents.profile_id`.
   - All `SECURITY DEFINER` functions enforce `search_path=""`.
   - Triggers `trg_guard_article_privileged_columns`, `trg_prevent_self_article_rating`, `trg_prevent_self_article_review`, and `trg_author_applications_updated_at` exist.

### 4.2 Application & Permission Verification (Post-Migration)
- Public article reading (`/articles`, `/articles/[slug]`, categories, author pages) works without login.
- Authenticated free user login required for comments/reviews (`?intent=` return), self-rating rejected by DB trigger.
- Approved author workflows (`author_applications` -> approval -> draft creation, autosave, submission, correction notes, revision restore).
- Upload limits (`10` images/article, `5 MiB`/file, `500 MB` quota, magic-byte validation, entitlement enforcement via `has_article_upload_entitlement()`).
- Editorial & Admin RBAC boundaries (`/admin/articles/**` vs editor restrictions on `F-01` admin-only routes).

---

## 5. Task 4 Confirmation & Approval Gate

- **Confirmed Target Project:** `https://kgqkvetdhtvlkvktdind.supabase.co` (`kgqkvetdhtvlkvktdind`)
- **Status:** **STOPPED — ZERO PRODUCTION SQL EXECUTED.**

Awaiting your explicit confirmation to execute:
1. `202612180001_articles_module.sql`
2. `202612190001_staging_security_remediation.sql`
3. `202612190002_articles_expansion.sql`
against `kgqkvetdhtvlkvktdind` (with deferred backup acknowledged).
