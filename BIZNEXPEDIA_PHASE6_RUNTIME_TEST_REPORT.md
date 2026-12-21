# BizNexpedia — Phase 6 Runtime Test Report

**Supabase Project Ref:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Verification Methods Used:**
1. Live HTTP SSR & API probes against production `.next` server (`next start -H 127.0.0.1 -p 3099`) connected to live `kgqkvetdhtvlkvktdind` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
2. Transactional (`DO $$ ... RAISE EXCEPTION`) rolled-back PostgreSQL runtime test suites executed directly against live `kgqkvetdhtvlkvktdind` (`supabase.execute_sql`, verified `0` residual rows afterward).
3. Local environment inspection (`.env.local` variable lengths/presence, zero secret exposure).

---

## 1. Environment Configuration Audit (Requirement 9)

| Variable | Status | Affected Tests / Runtime Behavior |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Present (`https://kgqkvetdhtvlkvktdind.supabase.co`) | Public reads & SSR active |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Present (`208` chars) | Public reads & anonymous guards active |
| `SUPABASE_SERVICE_ROLE_KEY` | **MISSING (`0` chars)** | **BLOCKS** live HTTP routes using `createAdminClient()` (`/api/articles/upload`, `/api/admin/articles/**`, `/api/articles/[slug]/view`, `/api/verification`, `/api/webhooks/razorpay`, `/api/analytics/track`) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | **MISSING (`0` chars)** | **BLOCKS** Razorpay Test Mode checkout (`POST /api/articles/subscriptions/create-order` returned `503`) |
| `RAZORPAY_KEY_SECRET` | **MISSING (`0` chars)** | **BLOCKS** Razorpay order API & signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | **MISSING (`0` chars)** | **BLOCKS** live Razorpay webhook signature delivery |
| `CRON_SECRET` | **MISSING (`0` chars)** | **BLOCKS** authenticated cron trigger (`POST /api/cron/subscriptions` returned `401`) |
| `RESEND_API_KEY` | **MISSING (`0` chars)** | Optional transactional email / newsletter delivery disabled |

---

## 2. Critical Live PostgreSQL Bugs Found During Phase 6 Testing (`FAIL`)

Live PostgreSQL runtime testing on `kgqkvetdhtvlkvktdind` uncovered **three critical runtime bugs** that mocked Vitest tests could not catch:

1. **CRITICAL BUG (`FAIL`) — `claim_razorpay_webhook_event` crashes with `42883: function pg_catalog.trim(text) does not exist`:**
   - Source: `202612190001_staging_security_remediation.sql` (lines 109, 124).
   - Because `SET search_path = ''` was paired with `pg_catalog.trim(...)`, PostgreSQL rejected `claim_razorpay_webhook_event` at runtime (`trim` is SQL syntax; catalog function is `pg_catalog.btrim`).
2. **CRITICAL BUG (`FAIL`) — `consume_rate_limit` crashes with `42883: function pg_catalog.trim(text) does not exist`:**
   - Source: `202612190001_staging_security_remediation.sql` (line 442).
   - Fails at runtime for the same `pg_catalog.trim` reason (`btrim` required).
3. **CRITICAL SECURITY BUG (`FAIL`) — `guard_article_privileged_columns()` and `guard_profile_privileged_columns()` bypassed for `authenticated` callers:**
   - Live `UPDATE` tests proved an `authenticated` author could set `editorial_status = 'approved'` and `is_editors_pick = TRUE` on their own article, and a contributor could set `editorial_status = 'approved'` on their own `profiles` row!
   - Root cause verified via `pg_get_functiondef()`: both trigger functions are declared `SECURITY DEFINER` owned by `postgres` and contain `IF ... OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role') ... THEN RETURN NEW; END IF;`. Inside a `SECURITY DEFINER` trigger owned by `postgres`, `CURRENT_USER` is **always** `'postgres'`, short-circuiting all column protections!
   - Local hotfix migration created (NOT yet applied): [202612190003_runtime_security_hotfix.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190003_runtime_security_hotfix.sql).

---

## 3. Master Runtime Test Matrix (`PASS` / `FAIL` / `BLOCKED` / `NOT TESTED`)

| Domain | Test Case | Status | Live Evidence |
|---|---|---|---|
| Public HTTP SSR | `GET /`, `/explore`, `/categories/individual`, `/articles`, `/articles/category/technology`, `/articles/search?q=India`, `/sitemap.xml`, `/robots.txt` | **PASS** | All returned HTTP `200` against `kgqkvetdhtvlkvktdind`; `/articles/nonexistent-test` returned `404` |
| Public APIs | `GET /api/articles` (`{"items":[],"total":0,...}`), `GET /api/categories` (5 live categories) | **PASS** | HTTP `200` with live database JSON |
| Auth Route Guards | `GET /admin/articles`, `GET /dashboard/articles`, `POST` on `/api/articles/upload`, `comments`, `rating`, `report`, `authors/apply`, `profiles`, `cron/subscriptions` | **PASS** | Redirected (`307` -> `/auth/login`) or returned HTTP `401` |
| Database Triggers & Auth | `handle_new_auth_user` creates `user_profiles` + `user_roles` (`3/3`) | **PASS** | Tested in rolled-back Postgres tx (`SUITE 1`) |
| Author Lifecycle DB | `author_applications` submit, cross-user RLS isolation, self-approve RLS block, `is_approved_article_author()` approved (`true`) & suspended (`false`) | **PASS** | Tested in rolled-back Postgres tx (`SUITE 1`) |
| Draft Privacy & Constraint | Private draft invisible (`0` rows) to `anon` & other user; `chk_article_published_requires_approved` present | **PASS** | Tested in rolled-back Postgres tx (`SUITE 1`) |
| Column Guard Triggers | `guard_article_privileged_columns` & `guard_profile_privileged_columns` block `authenticated` self-approval / `is_editors_pick` | **FAIL** | Bypassed due to `SECURITY DEFINER` + `CURRENT_USER = 'postgres'` (fix prepared in `202612190003`) |
| Public Discovery RPCs | `get_public_article_by_slug`, `get_public_author_profile`, `get_public_articles_by_author` on published row | **PASS** | Returned expected published data without `editor_notes` |
| Engagement & Self-Rating | Self-rating rejected (`42501`), cross-user comment edit (`0` rows), comment user impersonation (`42501`), aggregate counts (`rating=1, avg=4.00, review=1, comment=2`) | **PASS** | Tested in rolled-back Postgres tx (`SUITE 1`) |
| Payment & Refund RPCs | `process_razorpay_payment_captured` (`article` & `profile` scopes), `has_article_upload_entitlement()` (`false` -> `true` -> `false` on refund), `authenticated` blocked from calling RPC | **PASS** | Tested in rolled-back Postgres tx (`SUITE 2`) |
| Media Quotas (`10`/`500 MB`) | `reserve_article_media_slot` accepts 10/article, rejects 11th, rejects `>= 500 MB` excess | **PASS** | Tested in rolled-back Postgres tx (`SUITE 2`) |
| Webhook Claim & Rate Limit | `claim_razorpay_webhook_event` & `consume_rate_limit` | **FAIL** | Runtime `42883: function pg_catalog.trim(text) does not exist` (fix prepared in `202612190003`) |
| `F-03` Verification RLS | Cross-user `verification_documents` INSERT rejected live | **PASS** | Tested in rolled-back Postgres tx (`SUITE 2`) |
| Live Upload / Admin / Razorpay API | Live HTTPS Storage upload/delete, Razorpay Test Mode orders/webhooks, authenticated UI flows, view tracker | **BLOCKED** | Missing `SUPABASE_SERVICE_ROLE_KEY`, Razorpay test keys, `CRON_SECRET` in `.env.local` |
| Post-Test Cleanliness | Verify zero test records persisted on `kgqkvetdhtvlkvktdind` | **PASS** | `auth_users=1`, `profiles=2`, `articles=0`, `article_authors=0`, `article_tags=8` |
