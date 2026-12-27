# BizNexpedia — Bug Fix Log

- **Updated:** 2026-12-27
- **Latest Verification:** `npm run typecheck`, `npm run lint`, `npm test` (`30` files, `146/146` tests passed), `npm run build` (`45/45` pages), `next start -p 3108` (`Ready in 1230ms`)

---

### BUG-01 — `PATCH /api/account` & `AccountSettingsForm` HTTP 500 & `account_type` Privilege Escalation (`FIXED — Live in b29fc9f`)
- **Severity:** High
- **Root Cause:** `AccountSettingsForm` exposed an editable `<select id="acct-type">` and `PATCH /api/account` included `account_type` in an `authenticated`-scoped `UPDATE` while only catching Postgres `42703`, failing on `42501` and permitting `user_metadata.account_type` mutation.
- **Files Changed:** [src/app/api/account/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/account/route.ts), [src/components/forms/account-settings-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/account-settings-form.tsx)
- **Fix Implemented:** Reject non-admin `account_type` changes (`403`), omit `account_type` from user-session `user_profiles.update()` and `auth.updateUser()`, and render Account Type as read-only in `AccountSettingsForm`.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-01`).

---

### BUG-02 — `POST /api/auth/signout` Proxy / `0.0.0.0` Origin Redirect (`FIXED — Live in b29fc9f`)
- **Severity:** High
- **Root Cause:** `signout/route.ts` used raw `new URL(request.url).origin`, redirecting to `http://0.0.0.0:3000/auth/login` behind reverse proxies.
- **Files Changed:** [src/lib/auth/oauth.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/auth/oauth.ts), [src/app/auth/callback/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/auth/callback/route.ts), [src/app/api/auth/signout/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/auth/signout/route.ts), [src/app/api/auth/register/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/auth/register/route.ts), [src/app/api/auth/forgot-password/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/auth/forgot-password/route.ts)
- **Fix Implemented:** Centralized `resolveSafeAppOrigin(request)` in `src/lib/auth/oauth.ts` (allowlisted `x-forwarded-host` + safe `NEXT_PUBLIC_APP_URL` / `https://biznexpedia.com` fallback).
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-02`) and `tests/production-readiness.test.ts`.

---

### BUG-03 — Article Revision Restore Blocked Non-Approved Draft Authors (`FIXED — Live in b29fc9f`)
- **Severity:** Medium-High
- **Root Cause:** `restore/route.ts` checked legacy `canUserAuthorArticles()` instead of `getUserAccountEntitlement().canCreateArticleDraft`.
- **Files Changed:** [src/app/api/admin/articles/[id]/revisions/restore/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/admin/articles/%5Bid%5D/revisions/restore/route.ts)
- **Fix Implemented:** Switched gate to `getUserAccountEntitlement(...).canCreateArticleDraft` while keeping ownership and editable-status (`draft`, `changes_requested`) guards.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-03`).

---

### BUG-04 — Comment Report Returned HTTP 500 on Missing Comment ID & Allowed Self-Reports (`FIXED — Live in b29fc9f`)
- **Severity:** Medium
- **Root Cause:** `report/route.ts` inserted into `article_comment_reports` without verifying target comment existence/status or checking commenter ownership.
- **Files Changed:** [src/app/api/articles/comments/[commentId]/report/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/articles/comments/%5BcommentId%5D/report/route.ts)
- **Fix Implemented:** Pre-insert lookup verifying approved, non-deleted comment on a published article (`404` otherwise) and blocking self-reports (`400`).
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-04`).

---

### BUG-05 — `/api/health` Lacked Live DB Probe & Integration Readiness Flags (`FIXED — Live in b29fc9f`)
- **Severity:** Medium
- **Root Cause:** `health/route.ts` checked only env var presence via `isSupabaseConfigured()`.
- **Files Changed:** [src/app/api/health/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/health/route.ts)
- **Fix Implemented:** Added bounded read-only `categories` query (`databaseReachable`), returning `200`/`503` plus `status`, `version`, `emailConfigured`, `cronConfigured`, and `rateLimitBackend` without secret leakage.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-05`) and `tests/production-readiness.test.ts`.

---

### INT-01 — Doctor Form "Preview Profile" Hidden Before Initial Draft Save (`FIXED — Local Working Tree`)
- **Severity:** Low-Medium
- **Root Cause:** Header and Section 8 rendered `Preview Profile` only when `profileId` was already set, hiding Preview on unsaved drafts and skipping unsaved edits when `profileId` existed.
- **Files Changed:** [src/components/forms/doctor-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/doctor-profile-form.tsx), [tests/doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts)
- **Fix Implemented:** Added `handlePreviewProfile()` so editable Doctor forms always display **Preview Profile**, save current changes via `saveDraft({ skipRedirect: true })`, halt navigation (`if (!savedId) return;`) if validation or draft persistence fails, and navigate to `/dashboard/profiles/[id]/preview` once saved.
- **Regression Test:** Asserted in `tests/doctor-profile.test.ts` (renders all 3 Section 8 action buttons on initial new form).

---

### INT-02 — `getUserAccountEntitlement()` Fallback Misclassified Metadata-Less `doctor` Owners (`FIXED — Local Working Tree`)
- **Severity:** Low-Medium
- **Root Cause:** Fallback check `ownedSlugs.some((s) => s && s !== "individual")` classified Doctor-only owners lacking `account_type` metadata as `"business"` instead of `"individual"`, diverging from `inferAccountTypeFromCategorySlug()`.
- **Files Changed:** [src/lib/subscriptions/account-entitlements.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/subscriptions/account-entitlements.ts#L494-L496), [tests/doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts)
- **Fix Implemented:** Updated fallback condition to `s && s !== "individual" && s !== "doctor"`.
- **Regression Test:** Added `"infers individual account_type fallback for Doctor-only owners when account metadata is absent"` in `tests/doctor-profile.test.ts`.

---

### IND-01 — Complete Individual (`IND`) Profile Enhancement (`FIXED — Live in 0b5d6fa / Migration 20261226203207`)
- **Severity:** Feature Enhancement / Integration
- **Scope:** Implemented all 8 sections specified in `BizNexPedia_Individual_Profile_Enhancement-1.docx` without altering `BIZ`, `BRD`, `ORG`, `INS`, or `DOC`, keeping Trainer/Teacher separate from Doctor, and preserving all 6 existing `IND` fields (`current_role_title`, `affiliated_organisation`, `expertise_areas`, `education_summary`, `languages_known`, `notable_achievements`).
- **Files Changed / Added:** [src/types/database.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/types/database.ts), [src/lib/profiles/individual.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/profiles/individual.ts), [src/components/forms/individual-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/individual-profile-form.tsx), [src/components/forms/dynamic-profile-editor.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/dynamic-profile-editor.tsx), [src/app/api/profiles/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/route.ts), [src/app/api/profiles/[id]/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/route.ts), [src/app/api/profiles/[id]/submit/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/submit/route.ts), [src/components/public/profile-view.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/public/profile-view.tsx), [src/app/(admin)/admin/profiles/[id]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/profiles/%5Bid%5D/page.tsx), [supabase/migrations/202612270001_individual_profile_enhancement.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612270001_individual_profile_enhancement.sql), [supabase/seed.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/seed.sql), [tests/individual-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/individual-profile.test.ts).
- **Regression Test:** `6/6` tests passing in `tests/individual-profile.test.ts`.

---

### BRD-01 — Complete Brand (`BRD`) Profile Enhancement (`LIVE — Deployed in 8ebff26 / Migration 20261227111131`)
- **Severity:** Feature Enhancement / Integration
- **Scope:** Implemented all 7 Brand sections + Optional Franchise/Dealership & CSR initiatives per `BizNexPedia_Brand_Category_Audit (1).docx`, preserving all 5 legacy Brand fields (`parent_company`, `brand_category`, `flagship_offerings`, `origin_story`, `distribution_channels`) and keeping `IND`, `BIZ`, `ORG`, `INS`, and `DOC` intact. Added strict `http(s)` URL checking (`sanitizeStrictHttpUrl`), consolidated single HQ + Contact layout, `getLatestProfileVerifiedDate`, SEO metadata wiring, Admin Brand review card, `202612280001_brand_profile_enhancement.sql` (unapplied pending owner authorization), and regression tests.
- **Files Changed / Added:** [src/types/database.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/types/database.ts), [src/lib/profiles/brand.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/profiles/brand.ts), [src/lib/subscriptions/account-entitlements.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/subscriptions/account-entitlements.ts), [src/components/forms/brand-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/brand-profile-form.tsx), [src/components/forms/dynamic-profile-editor.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/dynamic-profile-editor.tsx), [src/components/public/profile-view.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/public/profile-view.tsx), [src/app/api/profiles/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/route.ts), [src/app/api/profiles/[id]/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/route.ts), [src/app/api/profiles/[id]/submit/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/submit/route.ts), [src/app/(public)/profiles/[slug]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(public)/profiles/%5Bslug%5D/page.tsx), [src/app/(public)/explore/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(public)/explore/page.tsx), [src/app/(contributor)/dashboard/profiles/[id]/edit/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(contributor)/dashboard/profiles/%5Bid%5D/edit/page.tsx), [src/app/(contributor)/dashboard/profiles/[id]/preview/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(contributor)/dashboard/profiles/%5Bid%5D/preview/page.tsx), [src/app/(admin)/admin/profiles/[id]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/profiles/%5Bid%5D/page.tsx), [supabase/migrations/202612280001_brand_profile_enhancement.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612280001_brand_profile_enhancement.sql), [supabase/seed.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/seed.sql), [tests/brand-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/brand-profile.test.ts).
- **Regression Test:** `6/6` tests passing in `tests/brand-profile.test.ts` (`30` total test files, `146/146` tests green).

---

### DB-01 through DB-08 — Supabase RLS, Public RPC & Index Hardening (`FIXED — Applied on kgqkvetdhtvlkvktdind`)
- **Severity:** High / Medium
- **Migration Applied:** [202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql) (`20261225192059`) alongside [202612250001_doctor_profile_category.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250001_doctor_profile_category.sql) (`20261225192010`).
- **Verified Post-Apply:** `rls_auto_enable()` revoked (`false`), 13 public read RPCs remain accessible, `0` multi-permissive `SELECT` policies remain, and all `24` FK covering indexes exist.
