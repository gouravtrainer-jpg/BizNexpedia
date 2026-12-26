# BizNexpedia — Final Project Audit

- **Project:** BizNexpedia (`https://biznexpedia.com`)
- **Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`, remote commit `b29fc9fd6b67f5d8fdf3d9eb23da10017e48d577`)
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Hosting Target:** Hostinger Managed Node.js (`engines.node >= 22.0.0`, Next.js `15.5.31`, React `19`, TypeScript)
- **Audit Date:** 2026-12-27

---

## 1. Architecture Overview

- **Frontend / App Router:** Next.js 15 App Router split into `(public)`, `(contributor)` (`/dashboard/*`), `(admin)` (`/admin/*`), `/auth/*`, and `/api/*` route handlers.
- **Auth & RBAC:** Supabase Auth SSR cookie sessions (`@supabase/ssr`) + `middleware.ts` route gating + server-side `getCurrentUserContext()` / `requireAdminApi()` / `requireStaffApi()` checks querying `public.user_profiles` and `public.user_roles` (`contributor`, `editor`, `admin`, `super_admin`).
- **Database & RLS:** 43 `public` tables in Supabase PostgreSQL 17 with RLS enabled on all 43 tables (**15/15** applied migrations through `202612250001`, `202612250002`, and `202612270001_individual_profile_enhancement` applied at version `20261226203207`, adding `21` Individual fields for `27` total IND fields). Public discovery uses `SECURITY DEFINER` RPCs (`get_public_profiles`, `get_public_profile_by_slug`, `get_public_reviews`, `get_public_articles`, `get_public_article_by_slug`, `get_public_article_reviews`, `get_public_article_comments`, `get_public_author_profile`, `get_popular_article_authors`).
- **Storage:** 3 buckets verified live: `profile-media` (`public: true`, 5 MB), `article-media` (`public: true`, 5 MB), `verification-documents` (`public: false`, 10 MB, signed URLs only).
- **Payments & Subscriptions:** Dual-mode (`PAYMENT_MODE=manual` active on production, or `razorpay`) supporting directory profile plans, `individual_premium_annual` (₹299/yr) / `business_premium_annual` (₹499/yr) account plans, Razorpay HMAC checkout & idempotent webhook RPCs, manual UTR/proof requests, and `/api/cron/subscriptions` expiry/scheduled-publish processing.
- **Email & Rate Limiting:** Resend HTTP API (`emailConfigured: true` verified via `/api/health`) with graceful in-app notification fallback; distributed rate limiting via Upstash Redis (optional) → Supabase `consume_rate_limit` RPC (`supabase_postgres` active live) → bounded memory fallback.

---

## 2. Prioritized Issue Register & Resolution Matrix

| ID | Severity | Status | Summary |
|---|---|---|---|
| `BUG-01` | **HIGH** | **FIXED (Live in `b29fc9f`)** | Blocked non-admin `account_type` tampering on `PATCH /api/account` (`403`) & read-only Account Type in `AccountSettingsForm`. |
| `BUG-02` | **HIGH** | **FIXED (Live in `b29fc9f`)** | Closed `0.0.0.0` / proxy redirect leaks via shared `resolveSafeAppOrigin(request)` across auth routes. |
| `DB-01`..`DB-08` | **HIGH / MEDIUM** | **FIXED (Applied on `kgqkvetdhtvlkvktdind`)** | Revoked `EXECUTE` on `public.rls_auto_enable()`, masked `user_id` in public article review/comment RPCs, hardened `articles`, `user_profiles`, `profiles`, `article_reviews`, `article_comments`, `reviews`, and `storage.objects` policies, consolidated 12 multi-permissive `SELECT` sets, and added 24 covering FK indexes (`202612250002_security_remediation`). |
| `BUG-03` | **MEDIUM-HIGH** | **FIXED (Live in `b29fc9f`)** | Fixed article revision restore to honor `getUserAccountEntitlement().canCreateArticleDraft`. |
| `BUG-04` | **MEDIUM** | **FIXED (Live in `b29fc9f`)** | Prevented FK `500` errors and self-reporting on `POST /api/articles/comments/[commentId]/report` (`404` / `400`). |
| `BUG-05` | **MEDIUM** | **FIXED (Live in `b29fc9f`)** | Added live read-only DB probe (`databaseReachable`) & integration readiness metadata to `GET /api/health`. |
| `INT-01` | **LOW-MEDIUM** | **FIXED (Local working tree)** | Always render **Preview Profile** alongside **Save Draft** & **Submit for Review** in `DoctorProfileForm`, save valid edits before previewing, and halt navigation (`if (!savedId) return`) when draft validation/save fails. |
| `INT-02` | **LOW-MEDIUM** | **FIXED (Local working tree)** | Updated `getUserAccountEntitlement()` fallback inference to classify metadata-less `doctor`-only owners as `"individual"` consistently with `inferAccountTypeFromCategorySlug()`. |
| `IND-01` | **FEATURE** | **IMPLEMENTED (DB Migration Applied `20261226203207`)** | Completed 8-section **Individual (`IND`)** profile enhancement (`src/lib/profiles/individual.ts`, `src/components/forms/individual-profile-form.tsx`, `PublicProfileView`, Admin review card, `DynamicProfileEditor` `facebook` link, API normalization/submit validation, and `202612270001_individual_profile_enhancement.sql` applied live on `kgqkvetdhtvlkvktdind`) while keeping `BIZ`/`BRD`/`ORG`/`INS`/`DOC` untouched. |
| `AUTH-01` | **MEDIUM** | **BLOCKED (Manual Dashboard)** | Enable **Leaked Password Protection** (`auth_leaked_password_protection` `WARN`) and confirm Google OAuth Site/Redirect URLs in Supabase Dashboard. |
| `DB-LINT-03` | **LOW** | **INVESTIGATED (Awaiting Approval if Desired)** | `public.user_profiles` `Users insert own profile row` policy wraps `(SELECT (auth.jwt() ->> 'email'))` instead of `((SELECT auth.jwt()) ->> 'email')` (`Lint 0003` on single-row `INSERT`). Can be optimized cleanly with zero access/regression risk; unapplied pending explicit DB approval. |
| `QA-LIVE-01` | **MEDIUM** | **BLOCKED / NOT TESTED** | Live interactive browser / authenticated E2E tests on `https://biznexpedia.com` require enabling Chrome remote debugging or running manual QA with a dedicated test account. |

---

## 3. Existing Feature Verification Summary

| Module | Live Production Status | Local / Automated Status |
|---|---|---|
| Public Discovery, Security Headers & `www` Redirect | **PASS** (`/`, `/explore`, 6 `/categories/*`, `/profiles/*`, `/articles`, `/pricing`, `/contact`, `308` apex redirect, CSP/HSTS) | **PASS** |
| 6 Categories (`IND`, `BIZ`, `BRD`, `ORG`, `INS`, `DOC`) + Trainer/Teacher Separation | **PASS** (`6` categories, `27` `IND` & `15` `DOC` fields live in DB; `/categories/doctor` `200`; `get_public_profiles` RPC verified) | **PASS** (`6/6` in `tests/individual-profile.test.ts`; `28` files / `136` tests total) |
| Doctor Profile Module (`DOC`) | **PASS** (Schema/RPC/Privacy `is_public = false`) / **BLOCKED** (Live interactive auth UI) | **PASS** (`6/6` tests in `tests/doctor-profile.test.ts` + `INT-01`, `INT-02`) |
| Auth & Account Management | **PASS** (`/dashboard`, `/admin`, `/dashboard/profiles/new` `307` → HTTPS `/auth/login`, API `401`) / **NOT TESTED** (Live Google OAuth browser login) | **PASS** |
| Articles & Admin Moderation | **PASS** (`/articles`, `/api/articles` `200`, DB RLS/triggers verified) / **NOT TESTED** (Live authenticated authoring) | **PASS** |
| Payments (`PAYMENT_MODE=manual`) & Storage | **PASS** (`/api/health` confirms `manual`, `emailConfigured: true`, `cronConfigured: true`; 3 Storage buckets + policies verified) / **NOT TESTED** (Live Razorpay & live binary upload) | **PASS** |

---

## 4. Remaining Manual Actions & Uncommitted Follow-Ups
1. **Apply Pending Individual Migration (`kgqkvetdhtvlkvktdind`):** Review and approve applying `supabase/migrations/202612270001_individual_profile_enhancement.sql` (adds 21 `individual` `category_fields` + extends `get_public_profiles()` JSON keyword matching; preserves all 6 existing `IND` fields & live `Vaibhav Gadhave` record).
2. **Commit & Push Follow-Up Changes:** Local fixes `INT-01`, `INT-02`, and `IND-01` Enhancement (`src/`, `tests/individual-profile.test.ts`, `supabase/migrations/202612270001_individual_profile_enhancement.sql`, `supabase/seed.sql`, and `docs/*.md`) await commit/push approval to `origin/main` + Hostinger rebuild.
3. **Supabase Dashboard:** Enable **Leaked Password Protection** (`auth_leaked_password_protection`), verify Google OAuth URLs, and periodically export manual `pg_dump` snapshots (Free plan shows `No backups`).
4. **Hostinger & Live QA:** Check Hostinger hPanel runtime/cron logs and perform an authenticated smoke pass with a dedicated test account across Google OAuth, Individual (`IND`) 8-section creation/approval, Doctor creation/approval, Article creation, and Manual Payment submission.
