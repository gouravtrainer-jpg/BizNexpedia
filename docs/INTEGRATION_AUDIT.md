# BizNexpedia — Complete Integration Audit Report

- **Date:** 2026-12-26
- **Production Website:** `https://biznexpedia.com`
- **GitHub Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`, latest remote commit `b29fc9fd6b67f5d8fdf3d9eb23da10017e48d577`)
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Hosting / Runtime:** Hostinger Managed Node.js (`engines.node >= 22.0.0`), Next.js `15.5.31`, React `19`

---

## 1. Phase 1 Audit Summary (Code, Database & Live Sync)

| Layer | Audited State | Status |
|---|---|---|
| Git & Repository | `main` at `b29fc9f`, matching `origin/main` (plus uncommitted verification fixes & docs locally) | **PASS** |
| Supabase Migrations | All `14` migrations applied (`20261216233556_initial_schema` → `20261225192059_202612250002_security_remediation`) | **PASS** |
| Database Tables & RLS | All `43` `public` tables have `relrowsecurity = true`; `rate_limit_buckets` intentionally has `0` policies (service-role only) | **PASS** |
| Profile Categories | `6` active categories (`IND`, `BIZ`, `BRD`, `ORG`, `INS`, `DOC`); Doctor kept strictly separate from `IND` / Trainer-Teacher | **PASS** |
| Storage Buckets & Policies | `profile-media` (`public: true`, 5 MB), `article-media` (`public: true`, 5 MB), `verification-documents` (`public: false`, 10 MB) + hardened `storage.objects` policies | **PASS** |
| Hostinger Live Deployment | Live `GET https://biznexpedia.com/api/health` (`200`), `/categories/doctor` (`200`), `/sitemap.xml` (`/categories/doctor`), `www` → apex (`308`), security headers (`CSP`, `HSTS`, `X-Frame-Options`, `nosniff`) | **PASS** |

---

## 2. Discovered Issues, Root Causes & Recommendations

| ID | Severity | Area | Root Cause | Affected Files / Objects | Database Dependencies | Status & Fix |
|---|---|---|---|---|---|---|
| `INT-01` | **Low-Medium** | Doctor Form UX | In `DoctorProfileForm`, Section 8 & header **Preview Profile** button only rendered when `profileId` already existed, omitting Preview on unsaved new drafts and risking stale preview when unsaved edits were present. | [doctor-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/doctor-profile-form.tsx) | `profiles`, `profile_field_values` | **Fixed locally** via `handlePreviewProfile()` (saves valid draft cleanly when `canEdit`, halts navigation if save fails, and routes to `/dashboard/profiles/[id]/preview`) + regression assertion in [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts). |
| `INT-02` | **Low-Medium** | Entitlement Inference | `getUserAccountEntitlement()` fallback inference checked `s !== "individual"` instead of excluding `"doctor"`, which would classify metadata-less Doctor-only owners as `"business"` instead of matching `inferAccountTypeFromCategorySlug()`. | [account-entitlements.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/subscriptions/account-entitlements.ts) | `user_profiles`, `profiles`, `categories` | **Fixed locally** (`s !== "individual" && s !== "doctor"`) + unit regression test in [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts). |
| `INT-03` | **Medium (External)** | Supabase Auth Hardening | Supabase Advisor flags `auth_leaked_password_protection` (`WARN`): HaveIBeenPwned leaked password checks are disabled in Auth settings. | Supabase Auth Configuration (`kgqkvetdhtvlkvktdind`) | None (Dashboard Auth toggle) | **BLOCKED (Manual)** — enable in Supabase Dashboard → Authentication → Password Security. |
| `INT-04` | **Low (Advisory)** | Postgres RLS InitPlan (`Lint 0003`) | `public.user_profiles` policy `Users insert own profile row` wraps `auth.jwt() ->> 'email'` inside `SELECT` rather than `((SELECT auth.jwt()) ->> 'email')`. Only triggers on single-row `INSERT`. | Live RLS policy on `public.user_profiles` | `202612250002_security_remediation.sql` | **Deferred / Non-blocking** — documented; no emergency DDL migration needed unless batch `user_profiles` inserts become heavy. |
| `INT-05` | **Medium (Testing Gap)** | Live Interactive Auth & E2E | Chrome DevTools remote debugging unavailable (`DevToolsActivePort` missing) and no dedicated QA test account credentials/authorization were provided for creating live users/Doctor submissions in production. | Live `/auth/*`, `/dashboard/*`, `/admin/*`, Google OAuth | Production Auth & Storage | **BLOCKED / NOT TESTED live** — requires manual smoke pass or authorized QA credentials. |
| `INT-06` | **Info (Ops)** | Supabase Free Backups | Supabase `Nexpedia` is on the Free tier (`LAST BACKUP: No backups`). | Project `kgqkvetdhtvlkvktdind` | Postgres `17.12` | **Operational Note** — schedule periodic manual `pg_dump` backups before future DDL. |

---

## 3. Module-by-Module Verification Matrix

- **Doctor Profile (`DOC`, Phase 2):** All 8 brief sections verified in exact order, exact declaration text (`DOCTOR_DECLARATION_TEXT`), single Section 7 contact block, optional repeatable `books_publications`, conditional Section 6 collaboration toggle, private `medical_registration_number` & `medical_registration_council` (`is_public = false`), manual verification separation, Admin Doctor review card, Schema.org `Physician` JSON-LD, and live `get_public_profiles` specialization/city search.
- **Existing 5 Categories (`IND`, `BIZ`, `BRD`, `ORG`, `INS`, Phase 3):** All 5 live category routes return `200`, existing `IND`/`BRD` profiles render cleanly on production, Trainer/Teacher remains distinct from `doctor`, and post-approval staged edit requests (`profile_edit_requests`) preserve live approved profiles.
- **Auth & Security (Phase 4):** `PATCH /api/account`, `POST /api/admin/roles`, `GET /api/profiles`, and `GET /api/cron/subscriptions` enforce auth (`401`/`403`); `rls_auto_enable()` revoked (`false`); `0` multi-permissive `SELECT` policies; `24` FK indexes; HSTS/CSP/`X-Frame-Options: DENY`/`nosniff` live; zero secrets in repo/responses.
- **Articles (Phase 5):** Public `/articles` & `/api/articles` live `200`; `get_public_article_reviews`/`comments` mask `user_id` unless self/admin; triggers guard moderation/deleted/author ownership columns; revision restore & safe article deletion verified in Vitest suites.
- **Payments & Storage (Phases 6–7):** Live `/api/health` confirms `PAYMENT_MODE=manual`, `razorpayConfigured: false`, `emailConfigured: true`, `cronConfigured: true`, `rateLimitBackend: "supabase_postgres"`. All 3 buckets and hardened `storage.objects` policies verified on live Postgres.
