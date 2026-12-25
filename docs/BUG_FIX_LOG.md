# BizNexpedia — Bug Fix Log

---

### BUG-01 — `PATCH /api/account` & `AccountSettingsForm` HTTP 500 & `account_type` Privilege Escalation
- **Severity:** High
- **Reproduction Steps:**
  1. Sign in as any `individual` contributor and visit `/dashboard/settings`.
  2. Click **Save Account Details** (or send `PATCH /api/account` with `accountType: "business"`).
  3. `PATCH /api/account` attempted `supabase.from("user_profiles").update({ ..., account_type })` with the authenticated user session, hitting Postgres `42501` (`permission denied`) because `account_type` is excluded from `GRANT UPDATE` and returning HTTP `500` (while also calling `supabase.auth.updateUser({ data: { account_type } })`).
- **Root Cause:** `AccountSettingsForm` exposed an editable `<select id="acct-type">` and `PATCH /api/account` included `account_type` in an `authenticated`-scoped `UPDATE` while only catching error code `42703`, not `42501`.
- **Files Changed:**
  - `src/app/api/account/route.ts`
  - `src/components/forms/account-settings-form.tsx`
- **Fix Implemented:** Blocked non-admin `account_type` changes with HTTP `403`, omitted `account_type` from user-session `user_profiles.update()` and `auth.updateUser()`, routed admin self-updates via `createAdminClient()`, and rendered Account Type as read-only in `AccountSettingsForm`.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-01`).

---

### BUG-02 — `POST /api/auth/signout` Proxy / `0.0.0.0` Origin Redirect
- **Severity:** High
- **Reproduction Steps:**
  1. Deploy behind Hostinger Node.js reverse proxy where `request.url` is `http://0.0.0.0:3000/api/auth/signout` with `x-forwarded-host: biznexpedia.com`.
  2. Submit `POST /api/auth/signout`.
  3. Location header resolved to `http://0.0.0.0:3000/auth/login` instead of `https://biznexpedia.com/auth/login`.
- **Root Cause:** `signout/route.ts` used `new URL(request.url).origin` directly instead of the trusted `resolveCallbackOrigin` logic used in `/auth/callback`.
- **Files Changed:**
  - `src/lib/auth/oauth.ts`
  - `src/app/auth/callback/route.ts`
  - `src/app/api/auth/signout/route.ts`
  - `src/app/api/auth/register/route.ts`
  - `src/app/api/auth/forgot-password/route.ts`
- **Fix Implemented:** Extracted `resolveSafeAppOrigin(request)` into `src/lib/auth/oauth.ts` (validating `x-forwarded-host` against an allowlist and falling back safely to `NEXT_PUBLIC_APP_URL` / `https://biznexpedia.com`) and applied it across all auth redirect routes.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-02`) and `tests/production-readiness.test.ts`.

---

### BUG-03 — Article Revision Restore Blocked Non-Approved Draft Authors
- **Severity:** Medium-High
- **Reproduction Steps:**
  1. As an `Individual` or `Business` contributor without an `article_authors` row, create an article draft and save edits (generating revisions).
  2. Call `POST /api/admin/articles/[id]/revisions/restore`.
  3. Endpoint returned `403 Forbidden`.
- **Root Cause:** `restore/route.ts` still gated access via legacy `canUserAuthorArticles()` instead of `getUserAccountEntitlement().canCreateArticleDraft` (introduced in `202612190004`).
- **Files Changed:**
  - `src/app/api/admin/articles/[id]/revisions/restore/route.ts`
- **Fix Implemented:** Switched gate to `getUserAccountEntitlement(...).canCreateArticleDraft` while keeping strict ownership (`article.author_id === ctx.userId`) and editable-status (`draft`, `changes_requested`) enforcement.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-03`).

---

### BUG-04 — Comment Report Endpoint Returned HTTP 500 on Nonexistent Comment ID & Allowed Self-Reports
- **Severity:** Medium
- **Reproduction Steps:**
  1. Send `POST /api/articles/comments/<missing-uuid>/report`.
  2. Insert failed on PostgreSQL FK constraint `23503`, returning HTTP `500`.
- **Root Cause:** Endpoint inserted directly into `article_comment_reports` without verifying comment existence, visibility (`approved`, `is_deleted = false`), or published parent article.
- **Files Changed:**
  - `src/app/api/articles/comments/[commentId]/report/route.ts`
- **Fix Implemented:** Added pre-insert lookup verifying the comment is active/approved on a published non-deleted article (`404` otherwise) and preventing self-reports (`400`).
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-04`).

---

### BUG-05 — `/api/health` Lacked Database Reachability Probe & Readiness Metadata
- **Severity:** Medium
- **Reproduction Steps:**
  1. Call `GET /api/health` when `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set but PostgreSQL is unreachable.
  2. Endpoint previously returned `200 { ok: true, databaseConfigured: true }` without checking DB connectivity.
- **Root Cause:** `health/route.ts` only checked env var string formatting via `isSupabaseConfigured()`.
- **Files Changed:**
  - `src/app/api/health/route.ts`
- **Fix Implemented:** Added a bounded (2.5s timeout) read-only `categories` head query in non-test runtime reporting `databaseReachable` (`503` when unreachable, `200` when reachable), plus `status`, `version`, `emailConfigured`, `cronConfigured`, and `rateLimitBackend` without exposing secrets.
- **Regression Test:** `tests/stabilization-regression.test.ts` (`BUG-05`) and `tests/production-readiness.test.ts`.

---

### DB-01 through DB-08 — Supabase RLS, Public RPC & Index Hardening (Pending Migration)
- **Severity:** High / Medium
- **Summary:** Prepared forward-only migration [202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql) (plus two fallback refinements for `articles.author_profile_id` and post-archive `article-media` cleanup) and verification suite [20261225_SECURITY_REMEDIATION_VERIFICATION.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql). **Not applied to production yet.**
