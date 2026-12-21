# BizNexpedia — Database Validation Report (Phase 5)

**Intended Staging Project Ref:** `zwzklaldvakikacqhsrd`  
**Active Connected MCP Ref (Checked & Halted):** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co` — **PRODUCTION**)  
**Target Scope:** Local Migration Chain (`202612170001`–`202612190002` + `supabase/seed.sql`) vs. Live Staging Execution (`zwzklaldvakikacqhsrd`)  
**Status Summary:** **PASS** (Static Migration & Local Build Checks) | **BLOCKED** (Live Staging DB Execution — MCP still points to `kgqkvetdhtvlkvktdind`)  
**Production Safety:** Zero SQL statements executed against production project `kgqkvetdhtvlkvktdind`.

---

## 1. Local Check Inventory & Build Verification

Re-executed locally in the current workspace:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc --noEmit`) | **PASSED** (`0` errors) | Full `src/` and `tests/` |
| Linter check | `npm run lint` (`next lint`) | **PASSED** (`No ESLint warnings or errors`) | Full Next.js codebase |
| Unit & mocked integration suite | `npm test` (`vitest run`) | **PASSED** (`8` files, `45/45` tests) | Mocked Supabase clients/RPCs + SQL string assertions; **NOT** live Postgres runtime |
| Production Next.js build | `npm run build` (`next build`) | **PASSED** (Next.js `15.5.31`, `38/38` static pages, exit `0`) | Compiled all app & API routes locally |

---

## 2. Step 1 Static Pre-Migration Audit Results

### 2.1 Migration Inventory & Execution Order (Verified)
1. `supabase/migrations/202612170001_initial_schema.sql` — `extensions` schema + `extensions.pgcrypto`, core enums, 23 core tables, sequences, triggers.
2. `supabase/migrations/202612170002_rls_and_storage.sql` — RLS enablement, least-privilege `REVOKE`/`GRANT`, public discovery RPCs, `profile-media` and `verification-documents` buckets & policies.
3. `supabase/migrations/202612170003_postgres_optimizations.sql` — `pg_trgm` / GIN search & foreign-key indexes.
4. `supabase/migrations/202612180001_articles_module.sql` — 12 article tables (`article_categories`, `article_tags`, `article_authors`, `articles`, `article_tag_relations`, `article_revisions`, `article_events`, `article_views`, `article_ratings`, `article_reviews`, `article_comments`, `article_comment_reports`), triggers, public discovery RPCs, `article-media` bucket, initial article categories/tags.
5. `supabase/migrations/202612190001_staging_security_remediation.sql` — Forward-only fix for `verification_documents` INSERT RLS tautology (`F-03`), `payment_webhook_events` processing state machine + atomic Razorpay settlement RPCs (`F-04`), and `rate_limit_buckets` + `consume_rate_limit` (`F-02`).
6. `supabase/migrations/202612190002_articles_expansion.sql` — Forward-only additive columns on `article_categories`, `articles`, `article_authors`; new tables `author_applications`, `article_payments`, `article_subscriptions`, `article_media`, `article_reports`; `is_approved_article_author()`, updated `guard_article_privileged_columns()`, atomic `reserve_article_media_slot()`, extended Razorpay webhook settlement RPCs, self-rating/review prevention triggers, `has_article_upload_entitlement()`, tightened `article-media` upload policy, public author/article RPCs, `article_author_plan` default setting, and newsletter storage in `admin_settings` / `audit_logs` / `notifications` compatibility.
7. `supabase/seed.sql` — 5 canonical categories (`IND`, `BIZ`, `BRD`, `ORG`, `INS`), dynamic `category_fields`, and 3 `admin_settings` keys (`pricing_config`, `subscription_rules`, `platform_defaults`) with idempotent `ON CONFLICT` upserts.

### 2.2 Destructive Operation Scan (Verified)
Scanned all 6 files under `supabase/migrations/*.sql`:
- `DROP TABLE`: **0 occurrences**
- `TRUNCATE`: **0 occurrences**
- `DROP COLUMN`: **0 occurrences**
- `DROP SCHEMA`: **0 occurrences**
- `DELETE FROM`: **1 bounded occurrence** in `202612190001_staging_security_remediation.sql` (`DELETE FROM public.rate_limit_buckets WHERE window_expires_at < v_now - INTERVAL '5 minutes'` inside `consume_rate_limit`).

### 2.3 Cross-Migration Compatibility Verification (Passed Statically)
- **UUID / Extension Placement:** `202612170001_initial_schema.sql` creates `extensions` schema with `pgcrypto`, matching `extensions.gen_random_uuid()` defaults in `202612190002_articles_expansion.sql`.
- **RPC Return-Type Parity (`42P13` Safety):** `get_public_articles` and `get_public_article_by_slug` in `202612190002_articles_expansion.sql` maintain identical `RETURNS TABLE (...)` column lists and types to `202612180001_articles_module.sql`.
- **Razorpay Settlement RPC Compatibility (`F-04` Continuity):** `202612190002_articles_expansion.sql` replaces `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, and `process_razorpay_payment_refunded` using identical parameter signatures to `202612190001_staging_security_remediation.sql`, keeping `service_role`-only `EXECUTE` grants while adding support for `article_payments` + `article_subscriptions`.
- **Foreign Keys & Separation of Concerns:** Author subscriptions cleanly use `article_payments` + `article_subscriptions` referencing `public.user_profiles(id)` instead of forcing nullable/unowned `profile_id` rows into core `payments`/`subscriptions`.

---

## 3. Live Staging Runtime Matrix (`[BLOCKED / UNTESTED]`)

Because no separate staging Supabase project URL, `SUPABASE_SERVICE_ROLE_KEY`, or Postgres/CLI runtime is available, the following **live database and Storage runtime checks remain UNTESTED**:

| Category | Runtime Check | Status |
|---|---|---|
| Schema Application | Apply `202612170001`–`202612190002` + `seed.sql` cleanly on empty staging Postgres | **BLOCKED (No staging DB)** |
| Table / Seed Parity | Verify all 29+ public tables (`categories`..`article_reports`), RLS flags, indexes, and seed counts via `docs/STAGING_ARTICLE_VERIFICATION.sql` | **BLOCKED (No staging DB)** |
| Author Workflow DB | Submit `author_applications` -> approve (`article_authors`) -> edit/resubmit -> suspend/restore -> DB trigger enforcement | **BLOCKED (No staging DB)** |
| Article Lifecycle DB | Create draft -> autosave -> submit -> correction notes -> editorial approve/schedule/publish -> revision restore (`article_revisions`) | **BLOCKED (No staging DB)** |
| Media & Quota Concurrency | Concurrent `reserve_article_media_slot` RPC calls enforcing 10 images/article (`5 MB` each, `500 MB` author cap) + orphan/rollback cleanup | **BLOCKED (No staging DB)** |
| Storage Buckets & RLS | Live uploads/deletes against `profile-media`, `verification-documents`, and `article-media` checking `has_article_upload_entitlement()` | **BLOCKED (No staging DB)** |
| Engagement & Abuse Guards | Live inserts on `article_ratings`, `article_reviews`, `article_comments`, `article_reports` + self-rating/review trigger rejection (`P0001` / constraint) | **BLOCKED (No staging DB)** |
| Analytics & Expiry Cron | Live `article_events` / `article_views` tracking + `POST /api/cron/subscriptions` expiry transition on `article_subscriptions` and `subscriptions` | **BLOCKED (No staging DB)** |
