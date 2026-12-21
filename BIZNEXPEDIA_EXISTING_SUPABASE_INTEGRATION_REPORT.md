# BizNexpedia — Existing Supabase Project Integration Plan & Audit Report

**Target Supabase Project Ref:** `kgqkvetdhtvlkvktdind`  
**Target Supabase URL:** `https://kgqkvetdhtvlkvktdind.supabase.co`  
**Execution Status:** **READ-ONLY VERIFICATION & PLAN COMPLETED — AWAITING EXPLICIT USER APPROVAL TO APPLY MIGRATIONS**  
**Write Safety Confirmed:** Zero database writes, migrations, seeds, or Storage changes executed in this phase.

---

## 1. Connected Project Verification (Task 1)

| Check | Result |
|---|---|
| `supabase.get_project_url` | `{"url":"https://kgqkvetdhtvlkvktdind.supabase.co"}` |
| Connected Project Reference | `kgqkvetdhtvlkvktdind` (**Exact Match Confirmed**) |
| Postgres Engine Version | PostgreSQL `17.12` on `aarch64-unknown-linux-gnu` (`64-bit`) |
| Installed Key Extensions (`extensions` schema) | `pgcrypto` (`1.3`), `pg_trgm` (`1.6`), `uuid-ossp` (`1.1`), `pg_stat_statements` (`1.11`), plus `pg_cron` (`1.6.4`) |

---

## 2. Existing Database Status & Live Data Inventory

Live read-only inspection via `list_tables`, `list_storage_buckets`, and `pg_*` catalogs confirmed that the core BizNexpedia platform is **fully initialized and actively storing production records**:

### 2.1 Existing Public Tables (23 Tables — All `rls_enabled = true`)

| Table | Live Rows | Preservation Requirement |
|---|---|---|
| `public.user_profiles` | `1` | Preserve intact (no drop/truncate) |
| `public.user_roles` | `1` | Preserve intact |
| `public.categories` | `5` (`individual`, `business`, `brand`, `organisation`, `institution`) | Preserve intact |
| `public.category_fields` | `27` | Preserve intact |
| `public.profiles` | `2` | Preserve intact |
| `public.profile_field_values` | `4` | Preserve intact |
| `public.profile_media` | `1` | Preserve intact |
| `public.profile_revisions` | `2` | Preserve intact |
| `public.submissions` | `2` | Preserve intact |
| `public.submission_events` | `2` | Preserve intact |
| `public.admin_settings` | `3` (`platform_defaults`, `pricing_config`, `subscription_rules`) | Preserve intact |
| `public.profile_sections`, `correction_notes`, `payments`, `payment_webhook_events`, `subscriptions`, `verification_requests`, `verification_documents`, `profile_views`, `daily_profile_stats`, `reviews`, `notifications`, `audit_logs` | `0` each | Preserve intact |

### 2.2 Existing Objects & Storage Buckets
- **Functions (`public`):** `18` functions (including `is_admin()`, `is_editorial_staff()`, `has_role(app_role)`, `set_updated_at()`, `get_public_profiles(...)`, `get_public_profile_by_slug(...)`, `get_public_reviews(...)`, `submit_profile(uuid)`, `guard_profile_privileged_columns()`, `prevent_audit_log_mutation()`, `record_profile_analytics_event(...)`).
- **Triggers (`public`):** `16` non-internal triggers.
- **Policies (`public` + `storage`):** `54` RLS policies.
- **Indexes (`public`):** `96` indexes.
- **Enums (`public`):** `app_role`, `editorial_status_type`, `payment_status_type`, `publication_status_type`, `subscription_status_type`, `verification_status_type`.
- **Storage Buckets (`storage.buckets`):**
  1. `profile-media` (`public = true`, 5 MiB limit, `image/jpeg`, `image/png`, `image/webp`) — `storage.objects` holds `1` live object.
  2. `verification-documents` (`public = false`, 10 MiB limit, `application/pdf`, `image/jpeg`, `image/png`).

---

## 3. Migration History (Live vs. Local Repository)

### 3.1 Already Applied on `kgqkvetdhtvlkvktdind` (`supabase.list_migrations`)
1. `20261216233556` — `initial_schema` (matches local `202612170001_initial_schema.sql`)
2. `20261216233646` — `rls_and_storage` (matches local `202612170002_rls_and_storage.sql`)
3. `20261216233714` — `postgres_optimizations` (matches local `202612170003_postgres_optimizations.sql`)

*Note: `supabase/seed.sql` data is already present (`5` categories, `27` category_fields, `3` admin_settings).*

### 3.2 Unapplied Local Migrations Required for Full Security & Article Module
1. `supabase/migrations/202612180001_articles_module.sql` — **NOT YET APPLIED**
2. `supabase/migrations/202612190001_staging_security_remediation.sql` — **NOT YET APPLIED**
3. `supabase/migrations/202612190002_articles_expansion.sql` — **NOT YET APPLIED**

**Migrations NOT to re-run:** Do **not** re-run `202612170001`, `202612170002`, `202612170003`, or `supabase/seed.sql`.

---

## 4. Backup Verification (Task 2)

Read-only telemetry from `kgqkvetdhtvlkvktdind`:
- `wal_level = 'logical'`, `archive_mode = 'on'`, `max_wal_senders = '5'`.
- `get_advisors` returned `MCP error -32600: You do not have permission to perform this action`, and Dashboard backup/PITR retention tier cannot be read from SQL alone.
- **Mandatory Pre-Execution Backup Gate:** Before authorizing `apply_migration` on `kgqkvetdhtvlkvktdind`, confirm a **fresh manual Backup / PITR checkpoint** in Supabase Dashboard (`Project Settings -> Database -> Backups`) or run `pg_dump` locally so existing rows (`user_profiles`, `user_roles`, `profiles`, `profile_field_values`, `profile_media`, `submissions`, `storage.objects`) can be restored cleanly if needed.

---

## 5. Migration Compatibility Analysis

1. **Zero Object Collisions:**
   - All `12` tables in `202612180001` (`article_categories`..`article_comment_reports`), `5` tables in `202612190002` (`author_applications`, `article_payments`, `article_subscriptions`, `article_media`, `article_reports`), `1` table in `202612190001` (`rate_limit_buckets`), and the new `article-media` Storage bucket have zero name overlaps with the existing `23` tables and `2` buckets.
2. **Core Schema Compatibility Verified Against Live `information_schema.columns`:**
   - `payments.profile_id` and `subscriptions.profile_id` are `NOT NULL` in live DB; `202612190002` avoids altering them and isolates author billing into `article_payments` and `article_subscriptions` referencing `user_profiles(id)`.
   - `notifications.profile_id` is nullable (`YES`), matching article notification inserts cleanly.
   - `admin_settings` (`setting_key`, `setting_value`, `description`, `is_public`) matches all new article/author setting upserts (`article_module_config`, `article_monetization_config`).
   - `pgcrypto` and `pg_trgm` exist in `extensions` schema, matching `extensions.gen_random_uuid()` and GIN indexes.
3. **Strict Execution Order Dependency:**
   - `202612180001_articles_module.sql` creates `article_categories`, `article_authors`, `articles`, and core article RPCs.
   - `202612190001_staging_security_remediation.sql` fixes live `verification_documents` `F-03`, adds `payment_webhook_events` retry states (`F-04`) + base `process_razorpay_payment_*` RPCs, and adds `rate_limit_buckets` + `consume_rate_limit` (`F-02`).
   - `202612190002_articles_expansion.sql` depends on **both** `202612180001` (extends `article_categories`, `articles`, `article_authors`, preserves `get_public_articles`/`get_public_article_by_slug` signatures) and `202612190001` (extends `process_razorpay_payment_*` RPCs to cover `article_payments`/`article_subscriptions`).
4. **Zero Destructive SQL:** `0` `DROP TABLE`, `0` `TRUNCATE`, `0` `DROP COLUMN`, `0` `DROP SCHEMA` in all 3 pending migrations.

---

## 6. Security Risks Identified (Prioritized)

| Risk | Live Status on `kgqkvetdhtvlkvktdind` | Mitigation Plan |
|---|---|---|
| **Live `F-03` Verification RLS Bug** | **PRESENT LIVE:** `pg_policies` confirms `Users insert own verification docs` has `vr.profile_id = vr.profile_id` | Fixed immediately when `202612190001` is applied |
| **Live `F-04` / `F-02` Webhook & Rate-Limit RPCs Missing** | **MISSING LIVE:** `payment_webhook_events` retry columns and `consume_rate_limit` RPC do not exist yet on `kgqkvetdhtvlkvktdind` | Added cleanly by `202612190001` |
| **`supabase_admin` `pg_default_acl`** | `supabase_admin` grants default privileges in `public`, whereas `postgres` defaults are locked down | All migrations run as `postgres` AND explicitly apply `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT ...` |
| **Missing Server Secrets in `.env.local`** | `SUPABASE_SERVICE_ROLE_KEY`, Razorpay keys, and `CRON_SECRET` are empty (`0` chars) | Populate `.env.local` server-side secrets (keep Razorpay in Test Mode `rzp_test_*` until live payment approval) |

---

## 7. Existing Data Preservation & Application Integration Plan

1. **Preserve Existing Data:**
   - Existing `2` profiles, `4` profile field values, `1` profile media object, `1` user & `1` role, `5` categories, `27` category fields, and `3` admin settings remain untouched (`ON CONFLICT DO NOTHING` only inserts new `article_categories`, `article_tags`, and `article_module_config` / `article_monetization_config` rows).
   - Zero changes to existing profile URLs, verification workflows, or `profile-media` objects.
2. **Article Module Integration Scope:**
   - Once approved and migrated, `.env.local` already points to `https://kgqkvetdhtvlkvktdind.supabase.co` with `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Adding `SUPABASE_SERVICE_ROLE_KEY` enables server-side admin moderation (`/admin/articles/**`), `/api/articles/upload` (10 images/article, 5 MiB max, 500 MiB author quota, magic-byte check), `/api/verification`, `/api/payments/*`, `/api/webhooks/razorpay`, `/api/cron/subscriptions`, and `rate_limit_buckets`.

---

## 8. Exact Execution Steps (Pending Your Approval)

After you confirm backup verification and grant explicit approval to mutate `kgqkvetdhtvlkvktdind`:

1. **Step A — Apply `202612180001_articles_module.sql`** via `supabase.apply_migration` (`name: "articles_module"`).
2. **Step B — Apply `202612190001_staging_security_remediation.sql`** via `supabase.apply_migration` (`name: "staging_security_remediation"`).
3. **Step C — Apply `202612190002_articles_expansion.sql`** via `supabase.apply_migration` (`name: "articles_expansion"`).
4. **Step D — Read-Only Post-Migration Verification:**
   - Execute `docs/STAGING_ARTICLE_VERIFICATION.sql` read-only queries + verify existing row counts (`profiles = 2`, `user_profiles = 1`, `categories = 5`, `category_fields = 27`, `admin_settings >= 5`).
   - Confirm `F-03` policy fix (`vr.profile_id = verification_documents.profile_id`), `article-media` bucket + entitlement RLS, `rate_limit_buckets`, and all `SECURITY DEFINER` functions with `search_path = ''`.
5. **Step E — Local App Verification (after you populate `.env.local` `SUPABASE_SERVICE_ROLE_KEY` & test Razorpay keys if desired):**
   - Run live verification checks against `kgqkvetdhtvlkvktdind` without modifying existing test/prod profile records, then re-run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.

---

## 9. Remaining Work After Database Migration Approval

1. Obtain explicit authorization + Supabase Dashboard backup confirmation to run Steps A–D on `kgqkvetdhtvlkvktdind`.
2. Add server-only secrets locally (`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, and Razorpay **Test Mode** `rzp_test_*` keys/webhook secret; optional `RESEND_API_KEY`).
3. Execute post-migration live functional & security verification across public reading, contributor drafts/author application, image uploads/quotas, editorial moderation, and Razorpay Test Mode webhooks.
4. Separate explicit approval before Vercel deployment or enabling Razorpay Live Mode.
