# BizNexpedia — Staging Security Remediation Report

**Target Architecture:** Next.js 15 App Router + Supabase PostgreSQL/Auth/Storage + Razorpay  
**Environment Boundary Respected:** **100% Local Only.** Zero SQL statements, migrations, seeds, or settings changes were executed against production Supabase (`kgqkvetdhtvlkvktdind`), and zero deployments were triggered.

---

## 1. Executive Summary of Remediations (F-01 through F-05)

| Finding | Risk Addressed | Remediation Summary | Verification Status |
|---|---|---|---|
| **F-01** | Editor role accessing sensitive admin SSR pages & admin metrics (`service_role` queries bypassing RLS) | Added `requireAdminUser()` and `requireSuperAdminUser()` to `src/lib/auth/rbac.ts`; enforced `requireAdminUser()` on all 9 sensitive `/admin/*` SSR routes; gated `/admin/page.tsx` revenue/users/verification queries & cards behind `ctx.isAdmin`; aligned `AdminShell` sidebar visibility; distinguished `401`/`403` in `/api/admin/roles`. | Verified locally via unit/SSR tests + `next build` |
| **F-02** | In-memory `Map` rate limiter unsuitable for serverless horizontal scaling | Refactored `src/lib/security/rate-limit.ts` to async distributed limiting: (1) optional Upstash Redis REST atomic pipeline (`UPSTASH_REDIS_REST_URL`/`TOKEN`), (2) built-in PostgreSQL `public.consume_rate_limit(...)` `SECURITY DEFINER` RPC backed by `public.rate_limit_buckets`, (3) bounded memory fallback only when unconfigured locally/in tests. Added server-side auth endpoints (`/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`), IP throttling on `/auth/callback`, and rate limits on `/api/payments/verify` and `PATCH /api/profiles/[id]`. | Verified locally via RPC/Upstash/API throttling tests |
| **F-03** | `verification_documents` INSERT RLS policy SQL shadowing bug (`vr.profile_id = vr.profile_id`) | Created forward-only migration `supabase/migrations/202612190001_staging_security_remediation.sql` dropping and recreating `"Users insert own verification docs"` with explicit table qualification (`vr.profile_id = public.verification_documents.profile_id`, `vr.id = public.verification_documents.verification_request_id`) plus prefix/path checks and active profile ownership check on `public.profiles`. Already-applied migrations untouched. | Verified via SQL static checks + API ownership tests (live Postgres check pending staging apply) |
| **F-04** | Razorpay webhook `23505` treating previously failed deliveries as successful duplicates + non-atomic multi-step settlement | Added `processing_status` (`processing`/`processed`/`failed`), `attempt_count`, `last_attempted_at`, partial index `idx_payment_webhook_events_failed`, `claim_razorpay_webhook_event(...)` (atomic insert / failed or stale reclaim / duplicate/in-progress detection), and transactional RPCs `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, `process_razorpay_payment_refunded` in `202612190001_staging_security_remediation.sql`. Updated `src/lib/razorpay/webhook-processor.ts`, `/api/webhooks/razorpay`, added `/api/admin/payments/reconcile`, and added a Webhook Reconciliation table on `/admin/payments`. | Verified via state-machine unit tests + admin reconciliation tests |
| **F-05** | Raw database/storage `.message` strings returned in HTTP JSON responses | Replaced `.message` database/storage leaks in client responses with safe generic HTTP messages while keeping structured `console.error(...)` server diagnostics across `/api/profiles`, `/api/profiles/[id]/submit`, `/api/upload`, `/api/admin/profiles/[id]/action`, `/api/admin/articles`, `/api/admin/articles/[id]`, `/api/admin/articles/taxonomy`, `/api/articles/upload`, and `/api/webhooks/razorpay`. | Verified via source scan + regression assertions |

---

## 2. Detailed Changes by Finding

### F-01: Server-Side Admin Role Enforcement
- **Root Cause:** Sensitive admin SSR pages (`audit-logs`, `payments`, `verification`, `roles`, `users`, `analytics`, `settings`, `subscriptions`, `notifications`) called `requireEditorialOrAdminUser()` (allowing `editor`) and queried via `createAdminClient()` (`service_role`).
- **Code Changes:**
  - `src/lib/auth/rbac.ts`: Added `requireAdminUser()` (redirects non-staff to `/dashboard?error=unauthorized`, non-admin editors to `/admin?error=admin_required`) and `requireSuperAdminUser()`.
  - `src/app/(admin)/admin/{audit-logs,payments,verification,roles,users,analytics,settings,subscriptions,notifications}/page.tsx`: Switched to `await requireAdminUser()`.
  - `src/app/(admin)/admin/page.tsx`: Skips `user_profiles`, `payments`, and `verification_requests` queries and hides corresponding cards when `!ctx.isAdmin`.
  - `src/components/layout/admin-shell.tsx`: Filtered `adminOnly` modules out of navigation for `editor` users (UI defense-in-depth).
  - `src/app/api/admin/roles/route.ts`: Separated `401 Unauthorized` vs `403 Forbidden`.

### F-02: Distributed Serverless Rate Limiting & Auth Endpoint Protection
- **Root Cause:** In-memory `Map` state resets on Vercel cold starts and is not shared across serverless instances; auth forms called Supabase client SDK directly without server rate limits.
- **Code & SQL Changes:**
  - `supabase/migrations/202612190001_staging_security_remediation.sql`: Added `public.rate_limit_buckets` (RLS enabled, `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`, `service_role` only) and `public.consume_rate_limit(p_key, p_max_requests, p_window_ms)` (`SECURITY DEFINER`, `SET search_path = ''`, single atomic `INSERT ... ON CONFLICT DO UPDATE` statement).
  - `src/lib/security/rate-limit.ts`: Async `checkRateLimit(key, maxRequests, windowMs)` supporting Upstash Redis REST pipeline when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set, falling back to `consume_rate_limit` RPC, and falling back to in-memory only when neither is configured.
  - Added `src/app/api/auth/{login,register,forgot-password}/route.ts` with rate limiting (`429` + `Retry-After`) and updated `src/app/auth/{login,register,forgot-password}/page.tsx` to submit through them; added IP rate limiting in `src/app/auth/callback/route.ts`, `src/app/api/payments/verify/route.ts`, and `PATCH` in `src/app/api/profiles/[id]/route.ts`.
  - Updated all 11 existing API callers to `await checkRateLimit(...)`.
  - Documented optional `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in `.env.example`.

### F-03: Forward-Only `verification_documents` Policy Fix
- **Root Cause:** Inside `"Users insert own verification docs"` in `202612170002_rls_and_storage.sql`, the `EXISTS (SELECT 1 FROM public.verification_requests vr WHERE ... AND vr.profile_id = profile_id)` clause resolved unqualified `profile_id` against `vr.profile_id`, creating the tautology `vr.profile_id = vr.profile_id`.
- **SQL Change:** `supabase/migrations/202612190001_staging_security_remediation.sql` drops `"Users insert own verification docs"` and recreates it with explicit `public.verification_documents.profile_id` and `public.verification_documents.verification_request_id` qualification, path-prefix validation (`<uid>/<profile_id>/verification/`), and active profile ownership check on `public.profiles`.

### F-04: Razorpay Webhook Idempotency, Retry Recovery & Reconciliation
- **Root Cause:** `payment_webhook_events` previously caught `23505` and returned `200 { ok: true, duplicate: true }` unconditionally—even if the initial attempt threw mid-processing and stored `processing_error`—and payment/subscription/profile updates executed as separate HTTP calls.
- **SQL & Code Changes:**
  - `supabase/migrations/202612190001_staging_security_remediation.sql`: Added `processing_status`, `attempt_count`, `last_attempted_at`, backfill, `idx_payment_webhook_events_failed`, `claim_razorpay_webhook_event(...)`, `process_razorpay_payment_captured(...)`, `process_razorpay_payment_failed(...)`, and `process_razorpay_payment_refunded(...)` (all `SECURITY DEFINER`, `SET search_path = ''`, `service_role` execute-only).
  - `src/lib/razorpay/webhook-processor.ts` & `src/app/api/webhooks/razorpay/route.ts`: Atomic claim -> `'already_processed'` returns `200 { ok: true, duplicate: true }`, `'in_progress'` returns `409`, `'claimed'`/`'reclaimed'` executes atomic settlement RPC and marks `'processed'` (or marks `'failed'` with `processing_error` and returns `500` so Razorpay retries).
  - `src/app/api/admin/payments/reconcile/route.ts`, `src/components/admin/webhook-reconcile-button.tsx`, and `src/app/(admin)/admin/payments/page.tsx`: Added admin-only manual reconciliation queue and one-click retry for failed events.

### F-05: Safe Client Error Responses
- **Code Changes:** Sanitized client JSON errors and logged full details server-side (`console.error`) in `src/app/api/profiles/route.ts`, `src/app/api/profiles/[id]/submit/route.ts`, `src/app/api/upload/route.ts`, `src/app/api/admin/profiles/[id]/action/route.ts`, `src/app/api/admin/articles/route.ts`, `src/app/api/admin/articles/[id]/route.ts`, `src/app/api/admin/articles/taxonomy/route.ts`, `src/app/api/articles/upload/route.ts`, and `src/app/api/webhooks/razorpay/route.ts`.

---

## 3. Complete Inventory of Created & Modified Files

### Forward SQL Migration
- `supabase/migrations/202612190001_staging_security_remediation.sql` *(new)*

### Source & Config Files Modified / Created
- `src/lib/auth/rbac.ts`
- `src/lib/security/rate-limit.ts`
- `src/lib/razorpay/webhook-processor.ts` *(new)*
- `src/components/layout/admin-shell.tsx`
- `src/components/admin/webhook-reconcile-button.tsx` *(new)*
- `src/app/(admin)/admin/page.tsx`
- `src/app/(admin)/admin/audit-logs/page.tsx`
- `src/app/(admin)/admin/payments/page.tsx`
- `src/app/(admin)/admin/verification/page.tsx`
- `src/app/(admin)/admin/roles/page.tsx`
- `src/app/(admin)/admin/users/page.tsx`
- `src/app/(admin)/admin/analytics/page.tsx`
- `src/app/(admin)/admin/settings/page.tsx`
- `src/app/(admin)/admin/subscriptions/page.tsx`
- `src/app/(admin)/admin/notifications/page.tsx`
- `src/app/api/auth/login/route.ts` *(new)*
- `src/app/api/auth/register/route.ts` *(new)*
- `src/app/api/auth/forgot-password/route.ts` *(new)*
- `src/app/auth/callback/route.ts`
- `src/app/auth/login/page.tsx`
- `src/app/auth/register/page.tsx`
- `src/app/auth/forgot-password/page.tsx`
- `src/app/api/webhooks/razorpay/route.ts`
- `src/app/api/admin/payments/reconcile/route.ts` *(new)*
- `src/app/api/admin/roles/route.ts`
- `src/app/api/admin/profiles/[id]/action/route.ts`
- `src/app/api/admin/articles/route.ts`
- `src/app/api/admin/articles/[id]/route.ts`
- `src/app/api/admin/articles/taxonomy/route.ts`
- `src/app/api/articles/upload/route.ts`
- `src/app/api/articles/[slug]/view/route.ts`
- `src/app/api/articles/[slug]/rating/route.ts`
- `src/app/api/articles/[slug]/comments/route.ts`
- `src/app/api/articles/comments/[commentId]/report/route.ts`
- `src/app/api/analytics/track/route.ts`
- `src/app/api/payments/create-order/route.ts`
- `src/app/api/payments/verify/route.ts`
- `src/app/api/profiles/route.ts`
- `src/app/api/profiles/[id]/route.ts`
- `src/app/api/profiles/[id]/submit/route.ts`
- `src/app/api/upload/route.ts`
- `src/app/api/verification/route.ts`
- `.env.example`

### Tests & Documentation
- `tests/staging-remediation.test.ts` *(new)*
- `tests/razorpay-and-cron.test.ts`
- `tests/security-remediation.test.ts`
- `tests/validation-and-security.test.ts`
- `docs/STAGING_REMEDIATION_REPORT.md` *(new)*
- `docs/STAGING_DEPLOYMENT_GUIDE.md` *(new)*
- `docs/PRODUCTION_MIGRATION_PLAN.md` *(new)*

---

## 4. Verification Results (Local)

All checks executed sequentially after the final code/test edit:

1. `npm run typecheck` (`tsc --noEmit`): **Passed** (exit code `0`)
2. `npm run lint` (`next lint`): **Passed** (`✔ No ESLint warnings or errors`)
3. `npm test` (`vitest run`): **Passed** — **7 test files passed (7/7), 40 tests passed (40/40)** (`0` failed, `0` skipped):
   - `tests/status-machine.test.ts` (`5/5`)
   - `tests/validation-and-security.test.ts` (`5/5`)
   - `tests/razorpay-and-cron.test.ts` (`4/4`)
   - `tests/articles-module.test.ts` (`5/5`)
   - `tests/security-remediation.test.ts` (`13/13`)
   - `tests/api-guards.test.ts` (`2/2`)
   - `tests/staging-remediation.test.ts` (`6/6`)
4. `npm run build` (`next build`, Next.js `15.5.31`): **Passed** (exit code `0`)

---

## 5. Remaining Blockers Before Production Promotion

1. **Staging Database Execution Pending Review:** `supabase/migrations/202612190001_staging_security_remediation.sql` has not yet been applied to an isolated staging Supabase project (waiting on explicit approval and staging project setup per `docs/STAGING_DEPLOYMENT_GUIDE.md`).
2. **Live PostgreSQL Runtime Verification Pending:** RLS evaluation of `"Users insert own verification docs"`, PL/pgSQL transaction rollback semantics under `process_razorpay_payment_*`, and live `consume_rate_limit` contention behavior are validated statically and via mocked Vitest suites locally; runtime verification on a live staging PostgreSQL instance is required before promoting to `kgqkvetdhtvlkvktdind`.
3. **Production Deployment Hold:** Do not execute any migration on production `kgqkvetdhtvlkvktdind` or deploy updated code until staging verification passes and a fresh production backup/snapshot is confirmed (`docs/PRODUCTION_MIGRATION_PLAN.md`).
