# BizNexpedia — Phase 6 Hotfix Execution & Re-Verification Report

**Target Supabase Project Ref:** `kgqkvetdhtvlkvktdind`  
**Target Supabase URL:** `https://kgqkvetdhtvlkvktdind.supabase.co`  
**Hotfix Migration Applied:** [`202612190003_runtime_security_hotfix.sql`](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190003_runtime_security_hotfix.sql)  
**Recorded Migration Version:** `20261219085649` (`name: "runtime_security_hotfix"`)  
**Migration Execution Result:** `{"success":true}` (applied once after verifying `get_project_url`)  
**Scope Boundary:** Live Razorpay payments NOT activated; Vercel production deployment NOT performed; remaining `BLOCKED` checks due to missing secrets are explicitly NOT claimed ready.

---

## 1. Exact SQL Changes Applied (`202612190003_runtime_security_hotfix.sql`)

1. **`public.claim_razorpay_webhook_event(TEXT, TEXT, JSONB, INTEGER)`:** Replaced `pg_catalog.trim(...)` with `pg_catalog.btrim(...)` while keeping `SECURITY DEFINER`, `SET search_path = ''`, and `service_role`-only `EXECUTE` grant.
2. **`public.consume_rate_limit(TEXT, INTEGER, INTEGER)`:** Replaced `pg_catalog.trim(...)` with `pg_catalog.btrim(...)` while keeping `SECURITY DEFINER`, `SET search_path = ''`, and `service_role`-only `EXECUTE` grant.
3. **`public.guard_profile_privileged_columns()` & `public.guard_article_privileged_columns()`:** Changed from `SECURITY DEFINER` (`is_security_definer = true`) to **`SECURITY INVOKER`** (`is_security_definer = false`, `SET search_path = ''`) so `CURRENT_USER` evaluates to the calling role (`'authenticated'` vs `'postgres'`/`'supabase_admin'`/`'service_role'`) instead of always `'postgres'`.
4. **Defense-in-Depth RLS Policy (`public.articles`):** Replaced `"Authors update own editable articles or staff updates"` (`UPDATE` for `{authenticated}`) so non-staff authors' `WITH CHECK` strictly locks `editorial_status IN ('draft', 'submitted')`, `publication_status = 'unpublished'`, `is_featured = false`, `is_editors_pick = false`, `is_scheduled = false`, `published_at IS NULL`, `published_by IS NULL`.

---

## 2. Before / After Definitions Verified on Live Database

| Object | Before (`202612190001`/`0002`) | After (`202612190003`, Live Verified) |
|---|---|---|
| `public.claim_razorpay_webhook_event` | `pg_catalog.length(pg_catalog.trim(p_event_id))` / `pg_catalog.trim(p_event_type)` (`ERROR 42883` at runtime) | `pg_catalog.length(pg_catalog.btrim(p_event_id))` / `pg_catalog.btrim(p_event_type)`; `prosecdef=true`, `acl=postgres=X/postgres,service_role=X/postgres` |
| `public.consume_rate_limit` | `pg_catalog.length(pg_catalog.trim(p_key))` (`ERROR 42883` at runtime) | `pg_catalog.length(pg_catalog.btrim(p_key))`; `prosecdef=true`, `acl=postgres=X/postgres,service_role=X/postgres` |
| `public.guard_profile_privileged_columns()` | `SECURITY DEFINER` (`prosecdef=true`, `CURRENT_USER` always `'postgres'`) | `SECURITY INVOKER` (`prosecdef=false`, `acl=postgres=X/postgres`, `SET search_path TO ''`) |
| `public.guard_article_privileged_columns()` | `SECURITY DEFINER` (`prosecdef=true`, `CURRENT_USER` always `'postgres'`) | `SECURITY INVOKER` (`prosecdef=false`, `acl=postgres=X/postgres`, `SET search_path TO ''`) |
| `"Authors update own editable articles or staff updates"` `WITH CHECK` | `((SELECT is_editorial_staff()) OR ((SELECT can_author_articles()) AND (author_id = (SELECT auth.uid()))))` | Enforces `editorial_status IN ('draft','submitted')`, `publication_status = 'unpublished'`, `is_featured = false`, `is_editors_pick = false`, `is_scheduled = false`, `published_at IS NULL`, `published_by IS NULL` for non-staff |

---

## 3. Phase C & Phase D Live Test Commands and Observed Outcomes (`HOTFIX_VERIFY`)

All SQL runtime checks were executed on live `kgqkvetdhtvlkvktdind` inside an atomic rolled-back `DO $$ ... RAISE EXCEPTION 'HOTFIX_VERIFY:%' $$` transaction using `SET LOCAL ROLE authenticated` / `anon` / `service_role` and `request.jwt.claims`, verifying **0** residual test records afterward:

| Test | Check Executed | Status | Observed Outcome |
|---|---|---|---|
| **Test 1 (Webhook Claim)** | `claim_razorpay_webhook_event('evt_hf_1', ...)` fresh -> in-flight repeat -> failed reclaim -> processed duplicate | **PASS** | `claimed` -> `in_progress` -> `reclaimed` -> `already_processed`; zero `42883` error |
| **Test 2 (Rate Limiter)** | `consume_rate_limit('hf:rl:...', 2, 60000)` 3 consecutive hits | **PASS** | Hit 1: `allowed=true, remaining=1`; Hit 2: `allowed=true, remaining=0`; Hit 3: `allowed=false, remaining=0, retry_after_seconds>=1`; zero `42883` error |
| **Test 3A (Articles Guard — Non-Admin Author)** | Authenticated approved author `UPDATE public.articles SET ...` | **PASS** | Permitted draft `title` edit & `editorial_status='submitted'` succeeded; `editorial_status='approved'`, `is_editors_pick=TRUE`, `is_scheduled=TRUE`, and `publication_status='published'` ALL **rejected** |
| **Test 3B (Articles Guard — Staff & Service Role)** | Authenticated `editor`, `super_admin`, and `service_role` `UPDATE` | **PASS** | Editor set `editorial_status='approved'` & `is_editors_pick=TRUE`; Super Admin set `publication_status='published'`; `service_role` updated `view_count` |
| **Test 3C (Profiles Guard — Contributor vs Admin/Service Role)** | Authenticated contributor `UPDATE public.profiles SET ...` | **PASS** | Permitted draft `tagline` edit succeeded; `editorial_status='approved'`, `payment_status='paid'`, and `publication_status='published'` ALL **rejected**; Admin approve & `service_role` payment update succeeded |
| **Phase D (Visibility & Isolation)** | `anon` & unrelated authenticated `reader` querying private draft vs published article | **PASS** | Private draft returned `0` rows to `anon` and unrelated user; published article returned `1` row via `get_public_article_by_slug()` |

---

## 4. Production Baseline Record-Count Comparison

Verified directly via `supabase.execute_sql` after all rolled-back Phase C/D tests:

| Table | Phase 6 Pre-Hotfix Baseline | Post-Hotfix & Post-Test Actual | Drift |
|---|---|---|---|
| `auth.users` | `1` | `1` | `0` |
| `public.user_profiles` | `1` | `1` | `0` |
| `public.profiles` | `2` | `2` | `0` |
| `public.articles` | `0` | `0` | `0` |
| `public.article_authors` | `0` | `0` | `0` |
| `public.article_tags` | `8` | `8` | `0` |
| `public.payment_webhook_events` | `0` | `0` | `0` |
| `public.rate_limit_buckets` | `0` | `0` | `0` |
| `public.article_categories` | `18` | `18` | `0` |
| `public.admin_settings` | `5` | `5` | `0` |

---

## 5. Remaining Blocked / Untested Items (Not Production-Ready Yet)

Fixing these three PostgreSQL bugs resolves all SQL/trigger failures (`FAIL` -> `PASS`), **but BizNexpedia still requires separate live integration validation once environment secrets are populated**:

| Area | Status | Reason |
|---|---|---|
| Server-side admin & upload HTTP routes (`/api/articles/upload`, `/api/admin/articles/**`, `/api/verification`, `/api/articles/[slug]/view`) | **BLOCKED** | `SUPABASE_SERVICE_ROLE_KEY` is missing (`0` chars) in `.env.local` |
| Razorpay Test Mode checkout, failed payment, refund & webhook HTTP signature verification | **BLOCKED** | `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are missing (`0` chars) |
| Subscription expiry cron (`POST /api/cron/subscriptions`) | **BLOCKED** | `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` are missing (`0` chars) |
| Storage binary upload/delete over HTTPS (`profile-media`, `verification-documents`, `article-media`) | **BLOCKED** | Blocked behind `SUPABASE_SERVICE_ROLE_KEY` & authenticated HTTP test session |
| Rich-text autosave / editorial UI browser walkthrough | **NOT TESTED** | Interactive Playwright/browser E2E test not executed yet |
