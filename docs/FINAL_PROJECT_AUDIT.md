# BizNexpedia — Final Project Audit

- **Project:** BizNexpedia (`https://biznexpedia.com`)
- **Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`, `HEAD` `fd6e31da6e97650a566a239ec65a482004f6359c`)
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Hosting Target:** Hostinger Managed Node.js (Next.js `15.5.31`, React `19`, TypeScript)
- **Audit Date:** 2026-12-26

---

## 1. Architecture Overview

- **Frontend / App Router:** Next.js 15 App Router split into `(public)`, `(contributor)` (`/dashboard/*`), `(admin)` (`/admin/*`), `/auth/*`, and `/api/*` route handlers.
- **Auth & RBAC:** Supabase Auth SSR cookie sessions (`@supabase/ssr`) + `middleware.ts` route gating + server-side `getCurrentUserContext()` / `requireAdminApi()` / `requireStaffApi()` checks querying `public.user_profiles` and `public.user_roles` (`contributor`, `editor`, `admin`, `super_admin`).
- **Database & RLS:** 43 `public` tables in Supabase PostgreSQL 17 with RLS enabled on all 43 tables. Public discovery uses `SECURITY DEFINER` RPCs (`get_public_profiles`, `get_public_profile_by_slug`, `get_public_reviews`, `get_public_articles`, `get_public_article_by_slug`, `get_public_article_reviews`, `get_public_article_comments`, `get_public_author_profile`, `get_popular_article_authors`).
- **Storage:** 3 buckets: `profile-media` (public, 5 MB), `article-media` (public, 5 MB), `verification-documents` (private, 10 MB, signed URLs only).
- **Payments & Subscriptions:** Dual-mode (`PAYMENT_MODE=manual` or `razorpay`) supporting directory profile plans, `individual_premium_annual` (₹299/yr) / `business_premium_annual` (₹499/yr) account plans, Razorpay HMAC checkout & idempotent webhook RPCs, manual UTR/proof requests, and `/api/cron/subscriptions` expiry/scheduled-publish processing.
- **Email & Rate Limiting:** Optional Resend HTTP API (`RESEND_API_KEY` + `EMAIL_FROM`) with graceful in-app notification fallback; distributed rate limiting via Upstash Redis (optional) → Supabase `consume_rate_limit` RPC → bounded memory fallback.

---

## 2. Existing Feature Inventory

| Module | Status | Notes |
|---|---|---|
| Public Discovery & Pages (`/`, `/explore`, `/categories/[slug]`, `/profiles/[slug]`, `/services`, `/pricing`, `/contact`, `/about`, `/privacy`, `/terms`, `sitemap.xml`, `robots.txt`) | **Preserved & Verified** | SSR + RPC discovery; strict security headers & CSP in `next.config.ts` |
| 6 Profile Categories (`IND`, `BIZ`, `BRD`, `ORG`, `INS`, `DOC`) | **Preserved** | `DOC` (`doctor`) added cleanly via `202612250001` (pending prod migration) |
| Doctor Profile Module (8-section form, validation, public view, admin panel) | **Implemented & Tested** | `medical_registration_number` & `medical_registration_council` kept `is_public = FALSE` and omitted from `PublicProfileView` |
| Auth & Account Management (`/auth/*`, Google OAuth, `/api/account`, `/api/account/avatar`) | **Repaired & Tested** | Fixed `account_type` 500/escalation bug and proxy `0.0.0.0` signout redirect |
| User Dashboard (`/dashboard/*`) & Staged Profile Edit Requests | **Preserved & Tested** | Post-approval edits stage safely in `profile_edit_requests` |
| Admin Dashboard (`/admin/*`) | **Preserved & Tested** | Server-side RBAC on every API and layout |
| Articles Module (authoring, rich-text sanitization, `article-media` quota, revisions, reviews, comments, reports, scheduling) | **Repaired & Tested** | Fixed revision restore contributor check + comment report 404/self-report handling; DB RLS hardened in `202612250002` |
| Payments & Subscriptions (Manual + Razorpay) | **Verified (Code & Mocks)** | Server-side pricing, HMAC & webhook idempotency verified via unit tests; live Razorpay not run (`PAYMENT_MODE=manual`) |
| Health & Cron (`/api/health`, `/api/cron/subscriptions`) | **Enhanced & Tested** | `/api/health` now probes live DB reachability safely without exposing secrets |

---

## 3. Identified Problems, Root Causes & Fixes Implemented

### Code-Level Fixes Implemented (This Session)
1. **BUG-01 (High):** `PATCH /api/account` & `AccountSettingsForm` — Saving settings threw HTTP `500` (`42501`) when `accountType` was submitted and permitted writing `user_metadata.account_type`. **Fixed** by rejecting non-admin `account_type` changes (`403`), omitting `account_type` from user-session `user_profiles.update()`, and making Account Type read-only in `AccountSettingsForm`.
2. **BUG-02 (High):** `POST /api/auth/signout` (plus `register`/`forgot-password` fallback) — Used raw `new URL(request.url).origin`, redirecting to `0.0.0.0` / `localhost` behind Hostinger reverse proxy. **Fixed** by extracting shared `resolveSafeAppOrigin(request)` in `src/lib/auth/oauth.ts`.
3. **BUG-03 (Medium-High):** `POST /api/admin/articles/[id]/revisions/restore` — Used `canUserAuthorArticles()` instead of `getUserAccountEntitlement().canCreateArticleDraft`, locking out non-approved draft authors. **Fixed**.
4. **BUG-04 (Medium):** `POST /api/articles/comments/[commentId]/report` — Missing target comment validation caused FK `23503` → HTTP `500` on missing IDs and allowed self-reporting. **Fixed** (`404` / `400`).
5. **BUG-05 (Medium):** `GET /api/health` — Checked only env string presence. **Fixed** to perform a bounded read-only DB probe (`databaseReachable`) and report `status`, `version`, `emailConfigured`, `cronConfigured`, and `rateLimitBackend`.

### Database / RLS Fixes Prepared (Forward-Only Migration, Not Applied Yet)
Prepared in [supabase/migrations/202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql):
- Revoke `EXECUTE` on `public.rls_auto_enable()` from `PUBLIC`, `anon`, `authenticated`.
- Mask `user_id` in `get_public_article_reviews` / `get_public_article_comments` unless row owner or admin.
- Prevent `article_reviews` / `article_comments` moderation bypass (`pre_moderated`) and owner un-hiding via `UPDATE`; block self-reviews on `public.reviews`.
- Harden `articles` `INSERT`/`UPDATE` (`author_profile_id` ownership, counters, scheduling, `editor_notes`, `rejected_reason`).
- Harden `user_profiles` `INSERT` (`account_type = 'individual'`, `is_active = TRUE`, JWT email) and `UPDATE` (`trg_guard_user_profile_privileged_columns`).
- Harden `profiles` (`category_id`, `rejected_reason`, `suspended_reason`, `is_paid_required`), `profile_field_values`, `author_applications`, and `storage.objects` (`payment-proof` immutability, `article-media` active-article delete guard, public bucket listing scope).
- Consolidate multiple permissive `SELECT` policies on 12 tables and add 24 covering FK indexes.

---

## 4. Remaining Limitations & Blockers
1. **Unapplied Migrations on Production (`kgqkvetdhtvlkvktdind`):** Both `202612250001_doctor_profile_category.sql` and `202612250002_security_remediation.sql` are pending user approval.
2. **Uncommitted Git Working Tree:** All Doctor feature files, stabilization fixes, migrations, tests, and docs are uncommitted on local `main`.
3. **External Configuration Not Tested Live:**
   - Supabase Auth **Leaked Password Protection** (`auth_leaked_password_protection`) is currently disabled in production.
   - Live browser Playwright E2E, live Google OAuth redirect on `https://biznexpedia.com`, live Razorpay checkout (`PAYMENT_MODE=manual`), and live Resend email delivery could not be executed in the offline sandbox / without external approval.
