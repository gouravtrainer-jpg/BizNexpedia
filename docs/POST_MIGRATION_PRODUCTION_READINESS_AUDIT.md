# BizNexpedia — Post-Migration Production Readiness, Security & Deployment Audit

**Audit Date:** 2026-12-17  
**Project:** BizNexpedia (`Next.js 15` + `Supabase PostgreSQL / Auth / Storage` + `Razorpay` + `Vercel`)  
**Supabase Project Reference:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Audit Mode:** Strictly Read-Only (No SQL mutations, no file refactoring, no live config/deployment changes)

---

## A. Executive Summary

### Overall Readiness
BizNexpedia's **core database schema, security architecture, and application codebase are substantially implemented and locally validated**, with all three SQL migrations and `seed.sql` applied cleanly on live Supabase project `kgqkvetdhtvlkvktdind`. All **23 public tables** have RLS enabled, `PUBLIC` privileges are revoked, non-invoker public views have been replaced with `search_path = ''` `SECURITY DEFINER` RPCs, `submit_profile(UUID)` runs atomically with `SELECT ... FOR UPDATE`, `audit_logs` is append-only via database trigger, and `typecheck`, `lint`, `27/27` unit/security tests, and `next build` all pass locally.

However, **BizNexpedia is NOT READY for public production cutover today**. Operational prerequisites (environment variables/secrets, Supabase Auth URLs, backup/PITR confirmation, Supabase Advisors review, initial `super_admin` bootstrap, and Razorpay webhook setup) remain unconfigured or unverified via read-only MCP permissions, and this audit independently identified **two High-impact and several Medium/Low code, RLS, and serverless architecture findings** that should be resolved before production traffic.

### Severity Summary
- **Critical Operational / Environment Blockers (3):** Missing `.env.local` & unverified Vercel production environment secrets (`ENV-01`), unverified Supabase Security/Performance Advisors & Backups/PITR (`OPS-01` — blocked on scoped PAT permissions), and unconfigured Auth redirect URLs / Razorpay webhook / initial `super_admin` (`OPS-02`).
- **High-Risk Findings (2):**
  - `F-01` — Admin SSR pages ([audit-logs](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/audit-logs/page.tsx), [payments](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/payments/page.tsx), [verification](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/verification/page.tsx), [roles](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/roles/page.tsx)) gate with `requireEditorialOrAdminUser()` (which admits `editor`) and query sensitive data via `createAdminClient()` (`service_role`), bypassing RLS `is_admin()` read restrictions.
  - `F-02` — Live rate limiter ([rate-limit.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/security/rate-limit.ts)) uses per-isolate in-memory `Map` state, which is ineffective across distributed Vercel serverless instances.
- **Medium-Risk Findings (4):**
  - `F-03` — Live RLS policy typo on `public.verification_documents` (`"Users insert own verification docs"` contains `vr.profile_id = vr.profile_id` tautology instead of `vr.profile_id = verification_documents.profile_id`).
  - `F-04` — Razorpay webhook idempotency ([webhooks/razorpay/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/webhooks/razorpay/route.ts)) inserts `payment_webhook_events` before processing and returns `{ ok: true, duplicate: true }` on `23505`, permanently skipping Razorpay retries even if initial processing recorded `processing_error` and returned `500`.
  - `F-05` — Raw PostgreSQL error string `updErr?.message` returned to client in [admin/profiles/[id]/action/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/admin/profiles/%5Bid%5D/action/route.ts#L212-L216).
  - `F-06` — `reviews` database schema and `get_public_reviews` RPC exist, but no contributor/public review submission route or UI workflow is implemented yet (non-blocking if reviews are deferred from V1, blocking if reviews are a launch requirement).
- **Low-Risk / Operational Findings (2):**
  - `F-07` — `npm audit --omit=dev` blocked by network policy in sandbox (`403 Forbidden` to `registry.npmjs.org`).
  - `F-08` — Repository files are currently untracked (`git status -s` shows `??` entries; no Git commit history created yet).

---

## B. Verification Matrix

Statuses: **PASS** (Verified with evidence), **FAIL** (Verified issue), **BLOCKED** (Could not verify with read-only permissions/sandbox), **NOT APPLICABLE**.

| Area | Check | Status | Evidence | Required Action |
| :--- | :--- | :--- | :--- | :--- |
| **Database & Migrations** | 3 expected migrations recorded in exact order | **PASS** | `list_migrations` & `supabase_migrations.schema_migrations`: `20261216233556` (`initial_schema`), `20261216233646` (`rls_and_storage`), `20261216233714` (`postgres_optimizations`). | None |
| **Database & Migrations** | Seed data (`5` categories, `27` fields, `3` settings) | **PASS** | Live `SELECT` counts: `seeded_categories=5`, `seeded_category_fields=27`, `seeded_admin_settings=3`. | None |
| **Database & Migrations** | 23 `public` tables exist with RLS enabled & `0` public views | **PASS** | `list_tables`: all 23 tables report `rls_enabled: true`. `information_schema.views`: `[]` (`0` rows). | None |
| **Database Privileges** | Zero `PUBLIC` grants, least-privilege `anon`/`authenticated`/`service_role`, column-scoped `UPDATE` | **PASS** | `role_table_grants` & `column_privileges`: `PUBLIC` has no grants; `anon` `SELECT` only on 6 public metadata/child tables; `authenticated` column-scoped `UPDATE` on `user_profiles` (7 cols) & `notifications` (1 col); `service_role` has `INSERT, SELECT` only on `audit_logs` and no `TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN`. | None |
| **Database Security** | `audit_logs` append-only trigger & `profiles` privileged-column guard trigger active | **PASS** | `pg_trigger`: `trg_audit_logs_append_only` (`prevent_audit_log_mutation`), `trg_guard_profile_privileged_columns`, `trg_profiles_assign_biznex_id`, `on_auth_user_created` (`trigger_state='O'`). | None |
| **Database Security** | Extensions (`pgcrypto`, `pg_trgm`) & `pg_default_acl` hardened | **PASS** | `pg_extension`: `pg_trgm` `1.6` & `pgcrypto` `1.3` in `extensions` schema. `pg_default_acl`: `postgres` defaults in `public` restricted to `postgres`. | None |
| **RLS Policies** | `verification_documents` INSERT `WITH CHECK` profile-match check | **FAIL** | Live `pg_policies`: `"Users insert own verification docs"` evaluates `vr.profile_id = vr.profile_id` instead of `vr.profile_id = verification_documents.profile_id` (see `F-03`). | Issue forward fix migration correcting condition to `vr.profile_id = verification_documents.profile_id`. |
| **RLS Policies** | `profiles`, `user_roles`, `payments`, `subscriptions`, `reviews`, `correction_notes` RLS | **PASS** | Inspected all 46 `pg_policies` rows on `public`: `user_roles` write restricted to `has_role('super_admin')`; `reviews` insert enforces `status = 'pending'`, `moderated_by IS NULL`, `is_published_profile`; `correction_notes` enforces `author_id = auth.uid()`. | None |
| **SECURITY DEFINER RPCs** | Fixed `search_path = ''`, `postgres` owner, restricted `proacl`, safe outputs | **PASS** | Inspected `pg_proc` (`proowner`, `prosecdef`, `proconfig`, `proacl`, `prosrc`): `submit_profile` (`authenticated` + `postgres` only, locks `FOR UPDATE`), `get_public_profiles`, `get_public_profile_by_slug`, `get_public_reviews`, `get_published_category_counts`, `record_profile_analytics_event` (`service_role` + `postgres` only). | None |
| **Storage** | Buckets & object RLS (`profile-media` public 5 MiB; `verification-documents` private 10 MiB) | **PASS** | `list_storage_buckets` + `pg_policies` on `storage.objects`: exact MIME types (`jpeg,png,webp` / `pdf,jpeg,png`), byte limits (`5242880` / `10485760`), folder-ownership + editable-state policies, `0` objects currently stored. | None |
| **Authentication & RBAC** | Callback open-redirect prevention, server-side guards, `no-store` headers | **PASS** | [auth/callback/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/auth/callback/route.ts) rejects `//` and `/\`; [middleware.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/middleware.ts) sets `Cache-Control: no-store, max-age=0`; all APIs use `getCurrentUserContext()` / `requireAdminApi()` / `requireStaffApi()`. | None |
| **Admin Portal RBAC** | Least-privilege isolation between `editor` and `admin` on SSR pages | **FAIL** | [admin/audit-logs/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/audit-logs/page.tsx), [admin/payments/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/payments/page.tsx), [admin/verification/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/verification/page.tsx), [admin/roles/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/roles/page.tsx) admit `editor` via `requireEditorialOrAdminUser()` and query via `createAdminClient()` (see `F-01`). | Guard admin-only SSR pages with `requireAdminUser()` (`isAdmin` check). |
| **Supabase Auth Config** | Site URL, Redirect URLs, Email confirmation, Password policy | **BLOCKED** | No read-only Supabase MCP tool exposes GoTrue Auth settings. | Verify manually in Supabase Dashboard (Section D). |
| **Super Admin Bootstrap** | Manual bootstrap documented & escalation blocked | **PASS** | `user_roles` write restricted to `super_admin` in RLS & [api/admin/roles/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/admin/roles/route.ts); manual bootstrap SQL documented in [DEPLOYMENT.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/DEPLOYMENT.md). | Execute manual SQL once after registering founder account. |
| **Payments (Razorpay)** | Server-side INR pricing, HMAC signature verify, order ownership, no paid downgrade | **PASS** | Inspected [create-order](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/payments/create-order/route.ts), [verify](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/payments/verify/route.ts), [razorpay/client.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/razorpay/client.ts): server computes paise amount, `timingSafeEqual` HMAC-SHA256, rejects refunded replay (`409`), ignores `23505` on `idx_subscriptions_unique_payment`, prevents paid->pending/failed downgrade. | Configure Razorpay keys & webhook secret before go-live. |
| **Payments (Webhooks)** | Retry safety if webhook fails after `payment_webhook_events` insert | **FAIL** | [webhooks/razorpay/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/webhooks/razorpay/route.ts#L64-L76) treats `23505` as `{ duplicate: true }` even if prior attempt failed with `processing_error` (see `F-04`). | Only short-circuit duplicate if `processed_at IS NOT NULL`. |
| **Cron & Background Jobs** | `vercel.json` schedule, `GET`+`POST` handler, `timingSafeEqual` `CRON_SECRET`, atomic claim | **PASS** | [vercel.json](file:///c:/Users/vaibh/Downloads/BizNexPedia/vercel.json) calls `/api/cron/subscriptions` at `0 2 * * *`; [cron/subscriptions/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/cron/subscriptions/route.ts) exports both `POST` and `GET`, checks Bearer `CRON_SECRET` (`length >= 16`) with `timingSafeEqual`, and claims status transitions atomically. | Set strong `CRON_SECRET` in Vercel Environment Variables. |
| **API Security** | Sanitized error responses & distributed rate limiting | **FAIL** | Raw DB error message returned at [admin/profiles/[id]/action/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/admin/profiles/%5Bid%5D/action/route.ts#L214) (`F-05`); in-memory rate limiter in [rate-limit.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/security/rate-limit.ts) (`F-02`). | Sanitize error string; adopt Redis/KV/Postgres rate limiting before high-volume traffic. |
| **Security Headers & XSS** | CSP, HSTS, `X-Frame-Options`, URL sanitization, JSON-LD escaping | **PASS** | [next.config.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/next.config.ts) sets CSP, HSTS, `DENY`, `nosniff`, `Permissions-Policy`; [profiles/[slug]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(public)/profiles/%5Bslug%5D/page.tsx#L143) escapes `<` as `\u003c`; no client secrets or hardcoded `localhost` in `src/`. | None |
| **Environment & Secrets** | `.env.example` complete, `.gitignore` ignores `.env*`, no leaked secrets in `src/` | **PASS** | [.env.example](file:///c:/Users/vaibh/Downloads/BizNexPedia/.env.example) lists all 11 vars; [.gitignore](file:///c:/Users/vaibh/Downloads/BizNexPedia/.gitignore) ignores `.env`, `.env.local`, `.env.*.local`; `Select-String` scan found all secret keys strictly in server modules. | Create `.env.local` locally & configure Vercel Env Vars (`ENV-01`). |
| **Environment Readiness** | Live `.env.local` / Vercel production environment variables present | **FAIL** | `Test-Path .env.local` -> `False`; `Test-Path .env` -> `False`; Vercel env vars not configured/verified. | Provision all required env vars in Vercel (and `.env.local` if running locally). |
| **Local Validation** | `typecheck`, `lint`, `test` (`27/27`), `build` (`26/26` static + dynamic/API) | **PASS** | Observed exit code `0` for `npm run typecheck`, `npm run lint`, `npm test` (5 files, 27 tests), and `npm run build`. | None |
| **Dependency Audit** | `npm audit --omit=dev` | **BLOCKED** | Returned exit code `1` (`403 Forbidden - POST https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` in sandbox). | Run `npm audit --omit=dev` in networked CI/developer shell before release. |
| **Advisors & Backups** | Supabase Security Advisor, Performance Advisor, Backups/PITR | **BLOCKED** | `get_advisors` (`security`, `performance`) returned `MCP error -32600: You do not have permission to perform this action`. Backup/PITR state not exposed by MCP. | Inspect manually in Supabase Dashboard (Section D). |

---

## C. Detailed Findings

### `ENV-01` — Production & Local Environment Variables Not Provisioned
- **Severity:** Critical (Operational Blocker)
- **Location:** [.env.example](file:///c:/Users/vaibh/Downloads/BizNexPedia/.env.example), Vercel Environment Settings
- **Technical Explanation:** `Test-Path .env.local` and `Test-Path .env` both returned `False`. Required runtime variables (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`, and optional `RESEND_API_KEY` / `EMAIL_FROM`) are documented in `.env.example` but not yet set in Vercel.
- **Potential Impact:** Protected routes redirect to login, server-side Supabase admin queries throw `Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server`, and payments/webhooks/cron reject requests with `503`/`401`.
- **Recommended Remediation:** Populate all required public and server-only variables in **Vercel Project Settings -> Environment Variables** (and `.env.local` for local verification). **Manual action required.**

### `OPS-01` — Supabase Advisors & Backup / PITR Verification Blocked
- **Severity:** Critical (Governance Blocker)
- **Location:** Live Supabase Project `kgqkvetdhtvlkvktdind`
- **Technical Explanation:** Calling MCP `get_advisors` (`security` and `performance`) failed with `MCP error -32600: You do not have permission to perform this action`, and no MCP tool exposes backup/PITR schedules.
- **Potential Impact:** Platform-level Security/Performance Advisor notices or missing automated backup/PITR coverage remain unverified ahead of launch.
- **Recommended Remediation:** Inspect **Reports -> Advisors (Security & Performance)** and **Project Settings -> Database -> Backups** manually in the Supabase Dashboard. **Manual action required.**

### `OPS-02` — Auth URLs, Initial `super_admin`, and Razorpay Webhook Unconfigured
- **Severity:** Critical (Operational Blocker)
- **Location:** Supabase Auth Configuration, `public.user_roles` (`0` rows), Razorpay Dashboard
- **Technical Explanation:** `public.user_profiles` and `public.user_roles` currently contain `0` rows, Supabase Auth Redirect URLs cannot be inspected via MCP, and live/test Razorpay webhook registration cannot be verified locally.
- **Potential Impact:** Email verification/password-reset links fail redirect validation, no administrator exists to review/publish profiles, and asynchronous `payment.captured` / `payment.failed` / `refund.processed` events will not arrive.
- **Recommended Remediation:** Complete all steps in Section D before go-live. **Manual action required.**

### `F-01` — Editor Role Can View Admin-Only SSR Pages via `createAdminClient()`
- **Severity:** High
- **Location:** [admin/audit-logs/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/audit-logs/page.tsx#L8-L16), [admin/payments/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/payments/page.tsx#L9-L19), [admin/verification/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/verification/page.tsx#L11-L21), [admin/roles/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/roles/page.tsx#L9-L17)
- **Technical Explanation:** Database RLS restricts `audit_logs`, `payments`, `verification_requests`, `verification_documents`, `user_profiles`, and `user_roles` to `is_admin()` (`admin` / `super_admin`), excluding `editor`. While all admin mutation APIs enforce `requireAdminApi()` or `ctx.isSuperAdmin`, these SSR pages call `requireEditorialOrAdminUser()` (allowing `editor`) and then query with `createAdminClient()` (`service_role`, bypassing RLS).
- **Potential Impact:** An `editor` user can browse admin-only pages (audit logs, payment histories, user emails, role matrix, verification applicant statements, and document filenames/paths), even though mutation buttons/signed URLs return `403`.
- **Evidence:** Direct file reads in Phase 1.
- **Recommended Remediation:** Add a `requireAdminUser()` helper in [rbac.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/auth/rbac.ts) and enforce it on admin-only SSR pages (`payments`, `subscriptions`, `verification`, `users`, `analytics`, `roles`, `audit-logs`, `settings`), keeping `requireEditorialOrAdminUser()` solely for editorial queues (`/admin`, `/admin/profiles/**`). Code change required before production if `editor` accounts will be issued.

### `F-02` — In-Memory Rate Limiter Not Shared Across Serverless Instances
- **Severity:** High (Production Scalability & Abuse Risk)
- **Location:** [src/lib/security/rate-limit.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/security/rate-limit.ts#L5-L49)
- **Technical Explanation:** `buckets` is an in-process JavaScript `Map` inside a serverless Next.js module. On Vercel, parallel requests hit separate ephemeral isolates and cold starts wipe counters.
- **Potential Impact:** Automated bursts against `/api/analytics/track`, `/api/payments/create-order`, `/api/upload`, `/api/verification`, or `/api/profiles` can bypass per-IP thresholds across concurrent function instances.
- **Evidence:** `const buckets = new Map<string, BucketEntry>();` in `rate-limit.ts`.
- **Recommended Remediation:** Back rate limiting with a distributed store (e.g., Upstash Redis / Vercel KV or a Supabase rate-limit table/RPC) prior to scaling traffic.

### `F-03` — Live RLS Policy Typo on `verification_documents` (`vr.profile_id = vr.profile_id`)
- **Severity:** Medium
- **Location:** Live `pg_policies` on `public.verification_documents` (`"Users insert own verification docs"`), [202612170002_rls_and_storage.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612170002_rls_and_storage.sql)
- **Technical Explanation:** The live policy `WITH CHECK` contains `(vr.profile_id = vr.profile_id)` (always true when non-null) instead of `(vr.profile_id = verification_documents.profile_id)`. Cross-user spoofing is still blocked because `vr.id = verification_documents.verification_request_id` and `vr.user_id = auth.uid()` are checked, and `/api/verification` validates ownership and path prefix. However, a direct PostgREST insert by a user with an existing `verification_request` could insert mismatched `profile_id` metadata.
- **Evidence:** Live `pg_policies` output for `verification_documents`.
- **Recommended Remediation:** Add a forward SQL migration (`202612170004_...sql`) using `DROP POLICY ...` / `CREATE POLICY ...` to compare `vr.profile_id = verification_documents.profile_id`.

### `F-04` — Failed Razorpay Webhook Retries Are Ignored as Duplicates
- **Severity:** Medium
- **Location:** [src/app/api/webhooks/razorpay/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/webhooks/razorpay/route.ts#L64-L76) and lines 274–281
- **Technical Explanation:** The handler inserts `razorpay_event_id` (`UNIQUE`) before business logic and updates `processing_error` on failure before returning `500`. When Razorpay retries the exact same `x-razorpay-event-id`, the `INSERT` hits SQLSTATE `23505` and immediately returns `200 { ok: true, duplicate: true }` without checking whether `processed_at IS NULL`.
- **Potential Impact:** A transient DB failure during `payment.captured`, `payment.failed`, or `refund.processed` permanently suppresses automatic webhook retries for that event ID, requiring manual reconciliation.
- **Evidence:** Direct code inspection of `webhooks/razorpay/route.ts`.
- **Recommended Remediation:** On `23505`, query `payment_webhook_events` for `processed_at`: return `duplicate: true` only when `processed_at IS NOT NULL`, and allow retry processing when `processed_at IS NULL`.

### `F-05` — Raw Database Error String Returned in Admin Action Endpoint
- **Severity:** Medium (Information Disclosure)
- **Location:** [src/app/api/admin/profiles/[id]/action/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/admin/profiles/%5Bid%5D/action/route.ts#L212-L216)
- **Technical Explanation:** On `updErr`, the handler returns `{ error: updErr?.message || "Failed to update profile" }` (`500`), forwarding raw PostgreSQL/PostgREST error messages to the HTTP client.
- **Recommended Remediation:** Return a generic `"Failed to update profile"` message to the client and log details strictly server-side.

### `F-06` — Reviews Workflow Scope Gap (DB Ready, API/UI Absent)
- **Severity:** Medium (Feature Scope)
- **Location:** `public.reviews` + `get_public_reviews` vs `src/app/api/`
- **Technical Explanation:** While the `reviews` table, RLS rules, and `get_public_reviews` RPC are live and hardened, no `/api/reviews` submission/moderation endpoint or UI component is wired in `src/`.
- **Recommended Remediation:** Confirm whether public reviews are deferred to post-V1 or must be implemented before launch.

### `F-07` — Dependency Vulnerability Audit Blocked in Offline Sandbox
- **Severity:** Low (Verification Gap)
- **Location:** [package.json](file:///c:/Users/vaibh/Downloads/BizNexPedia/package.json), [package-lock.json](file:///c:/Users/vaibh/Downloads/BizNexPedia/package-lock.json)
- **Technical Explanation:** `npm audit --omit=dev` exited `1` with `403 Forbidden` because outbound `POST` to `registry.npmjs.org` is blocked in the sandbox.
- **Recommended Remediation:** Run `npm audit --omit=dev` in a networked environment before production deployment.

### `F-08` — Uncommitted Workspace State
- **Severity:** Low (DevOps)
- **Location:** Repository working tree
- **Technical Explanation:** `git status -s` shows all project files as untracked (`??`).
- **Recommended Remediation:** Perform a final secret-free diff review and commit cleanly to GitHub prior to connecting Vercel Git deployments.

---

## D. Outstanding Manual Configuration (Pre-Launch Checklist)

1. **Vercel Environment Variables (Project Settings -> Environment Variables):**
   - Public: `NEXT_PUBLIC_APP_URL` (canonical HTTPS domain), `NEXT_PUBLIC_APP_NAME` (`BizNexpedia`), `NEXT_PUBLIC_SUPABASE_URL` (`https://kgqkvetdhtvlkvktdind.supabase.co`), `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`.
   - Server-Only Secrets (never `NEXT_PUBLIC_`): `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET` (32+ random chars).
   - Optional Email: `RESEND_API_KEY`, `EMAIL_FROM`.
2. **Supabase Auth Configuration (Supabase Dashboard -> Authentication):**
   - **URL Configuration:** Set **Site URL** to your production origin (e.g., `https://biznexpedia.in`) and add Redirect URLs `https://<domain>/auth/callback` and `https://<domain>/auth/reset-password` (plus staging/local URLs if used).
   - **Providers -> Email:** Ensure **Confirm email** is enabled and verify minimum password length matches Zod (`>= 8`, uppercase + number).
3. **Initial `super_admin` Bootstrap (One-Time Manual SQL):**
   - Register the founder account through `/auth/register` and confirm the email link.
   - In **Supabase Dashboard -> SQL Editor**, run:
     ```sql
     INSERT INTO public.user_roles (user_id, role)
     SELECT id, 'super_admin'
     FROM public.user_profiles
     WHERE email = '<founder-email>'
     ON CONFLICT (user_id, role) DO NOTHING;
     ```
4. **Razorpay Test-to-Live & Webhook Configuration:**
   - Configure **Test Mode** API keys first, register Webhook URL `https://<domain>/api/webhooks/razorpay` subscribed to `payment.captured`, `payment.failed`, and `refund.processed`, set `RAZORPAY_WEBHOOK_SECRET`, validate end-to-end test payments, then rotate to Live keys at go-live.
5. **Cron Authentication (`CRON_SECRET`):**
   - Set `CRON_SECRET` in Vercel so automated daily `GET /api/cron/subscriptions` invocations (`0 2 * * *` UTC in `vercel.json`) authenticate with `Authorization: Bearer <CRON_SECRET>`.
6. **Supabase Advisors & Backups / Monitoring:**
   - Review **Supabase Dashboard -> Reports -> Advisors (Security & Performance)**.
   - Verify **Project Settings -> Database -> Backups** (daily backups / PITR status for region).
   - Monitor Vercel Runtime Logs, `public.audit_logs`, and `public.payment_webhook_events` (`processing_error IS NOT NULL`).

---

## E. Post-Deployment Smoke Test Plan (Execute in Staging / Controlled Pre-Launch)

- **Authentication:** Register a new contributor, complete email verification via `/auth/callback`, test login/logout, test forgot/reset password, and verify unauthenticated access to `/dashboard` and `/admin` redirects to `/auth/login` with `Cache-Control: no-store`. Verify `/auth/callback?next=//evil.com` redirects safely to `/dashboard`.
- **Profiles & Workflows:** Create a draft (`IND`/`BIZ`), test autosave/edit, attempt cross-user `PATCH /api/profiles/[otherId]` (`403`), call `submit_profile` (`200`, 1 revision + 1 submission created), test immediate duplicate submit (`409`), run editorial `start_review` -> `request_changes` -> resubmit -> `approve` -> `publish`, and confirm public visibility at `/explore`, `/profiles/[slug]`, and `/sitemap.xml` without internal columns exposed.
- **Storage:** Upload JPEG/PNG/WebP under `5 MiB` to `profile-media`; reject invalid MIME (`.svg`, `.exe`) and `>5 MiB`; confirm contributor cannot overwrite media once profile leaves `draft`/`changes_requested`; upload verification PDF under `10 MiB` to `verification-documents`; confirm direct unauthenticated URL fails and `/api/admin/verification/document-url` requires `admin`/`super_admin` and returns a 120s signed URL only for registered documents.
- **Reviews (when UI/API enabled):** Submit a pending review, verify `author_user_id` is absent from `get_public_reviews`, approve as admin, verify public rendering.
- **Payments & Webhooks (Razorpay Test Mode):** Create order (`POST /api/payments/create-order`) on paid category (`business`/`brand`), complete test checkout + verify (`POST /api/payments/verify`), confirm `payment_status = 'paid'` & `subscription_status = 'active'` without auto-publishing or auto-verifying, replay identical `payment.captured` webhook (`{ duplicate: true }`), submit invalid HMAC signature (`400`), test `payment.failed` (confirm previously paid profile stays `paid`), and process test `refund.processed` (confirm `payment_status = 'refunded'` and replay on `/api/payments/verify` returns `409`).
- **Administration & Escalation:** Verify `super_admin` role toggle works and cannot self-revoke `super_admin`; verify normal contributor cannot access `/admin` or `/api/admin/*` (`403`) or assign `super_admin` via PostgREST.
- **Cron:** Invoke `/api/cron/subscriptions` without `CRON_SECRET` (`401`), invoke with valid `Authorization: Bearer <CRON_SECRET>` (`200`), verify expiring/expired handling and idempotency on immediate second run.

---

## F. Deployment Gate Decision

### **1. NOT READY — Critical blockers remain.**

**Rationale:**
- **Database, migrations, seed data, and Next.js local builds are clean** (`typecheck`, `lint`, `27/27` tests, and `next build` all pass, and all 3 migrations + `seed.sql` are verified live on `kgqkvetdhtvlkvktdind`).
- **However, direct Production deployment is NOT READY** due to:
  1. Missing environment & third-party configuration (`ENV-01`, `OPS-02`: `.env.local`/Vercel secrets, Auth URLs, `super_admin` bootstrap, Razorpay webhook).
  2. Blocked operational governance checks (`OPS-01`: Supabase Security/Performance Advisors and Backup/PITR verification require direct Dashboard review).
  3. High/Medium security & reliability items verified during this audit (`F-01` SSR `editor` read exposure via `createAdminClient()`, `F-02` non-distributed in-memory rate limiter, `F-03` live `verification_documents` RLS `vr.profile_id = vr.profile_id` tautology, `F-04` webhook retry lock after `processing_error`, and `F-05` raw DB error string in `admin/profiles/[id]/action`).

*(Note: Once environment variables and Auth redirect URLs are configured, the build is suitable for an **isolated staging environment** to execute the smoke tests after fixing `F-01`, `F-03`, `F-04`, and `F-05`.)*
