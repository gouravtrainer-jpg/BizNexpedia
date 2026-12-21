# BizNexpedia — Staging Deployment & Verification Guide

**Scope:** Isolated **Staging** Supabase Project + Vercel Preview/Staging Environment  
**Safety Guarantee:** Zero modifications to existing production Supabase (`kgqkvetdhtvlkvktdind`) or live production hosting.

---

## 1. Create a Separate Staging Supabase Project

1. Open **Supabase Dashboard → New Project** in a staging/dev organization (or separate project slot).
2. Name the project `biznexpedia-staging`, choose region **ap-south-1 (Mumbai)**, and record its new Project Reference (`<STAGING_PROJECT_REF>`).
3. Never reuse production `SUPABASE_SERVICE_ROLE_KEY`, Razorpay live keys, or `CRON_SECRET`.

---

## 2. Configure Staging Environment Variables

Create staging environment variables in Vercel Preview/Staging (and optionally `.env.staging.local` locally — never committed):

| Variable | Staging Value Guidance | Visibility |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://<staging-preview-domain>` (or `http://localhost:3000` locally) | Public |
| `NEXT_PUBLIC_APP_NAME` | `BizNexpedia Staging` | Public |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<STAGING_PROJECT_REF>.supabase.co` | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Staging project `anon` key | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Staging project `service_role` key | Secret (Server-Only) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Razorpay **Test Mode** Key ID (`rzp_test_...`) | Public |
| `RAZORPAY_KEY_SECRET` | Razorpay **Test Mode** Key Secret | Secret (Server-Only) |
| `RAZORPAY_WEBHOOK_SECRET` | Staging webhook signing secret from Razorpay Test Dashboard | Secret (Server-Only) |
| `CRON_SECRET` | Dedicated 32+ char staging secret | Secret (Server-Only) |
| `UPSTASH_REDIS_REST_URL` | *(Optional)* Staging Upstash Redis REST URL | Secret (Server-Only) |
| `UPSTASH_REDIS_REST_TOKEN` | *(Optional)* Staging Upstash Redis REST Token | Secret (Server-Only) |

> **Distributed Rate Limiter Behavior:** If `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are unset, `src/lib/security/rate-limit.ts` automatically uses the built-in Supabase PostgreSQL `public.consume_rate_limit(...)` RPC introduced in `202612190001_staging_security_remediation.sql`.

---

## 3. Apply Migrations to Staging in Exact Order

Run against `<STAGING_PROJECT_REF>` **only** (using Supabase CLI linked to staging, or Supabase Dashboard SQL Editor in staging):

1. `supabase/migrations/202612170001_initial_schema.sql`
2. `supabase/migrations/202612170002_rls_and_storage.sql`
3. `supabase/migrations/202612170003_postgres_optimizations.sql`
4. `supabase/migrations/202612180001_articles_module.sql`
5. `supabase/migrations/202612190001_staging_security_remediation.sql`
6. `supabase/seed.sql`

> **Do not** edit earlier migrations; `202612190001_staging_security_remediation.sql` is strictly forward-only.

---

## 4. Configure Staging Auth & Razorpay Test Webhooks

1. In Staging **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** Staging URL (`https://<staging-preview-domain>`)
   - **Redirect URLs:** `https://<staging-preview-domain>/auth/callback`, `https://<staging-preview-domain>/auth/reset-password`
2. Register 3 staging test accounts via `/auth/register` and promote roles directly in staging SQL Editor:
   - Contributor account (default `contributor` role only)
   - Editor account (`INSERT INTO public.user_roles (user_id, role) VALUES ('<editor-uuid>', 'editor');`)
   - Admin / Super Admin account (`super_admin`)
3. In Razorpay **Test Mode → Webhooks**, add webhook URL `https://<staging-preview-domain>/api/webhooks/razorpay` subscribed to:
   - `payment.captured`
   - `payment.failed`
   - `refund.processed`

---

## 5. Staging Verification Checklist

Run these manual and SQL checks against staging before approving production promotion:

1. **RLS Policy Fix (F-03):**
   Run read-only SQL check in staging:
   ```sql
   SELECT policyname, with_check
   FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'verification_documents'
     AND policyname = 'Users insert own verification docs';
   ```
   Confirm `with_check` contains `vr.profile_id = verification_documents.profile_id` (and NOT `vr.profile_id = vr.profile_id`). Also confirm a staging contributor receives RLS `42501` / API `403` when submitting a verification document tied to another profile or another user's path prefix.
2. **Admin RBAC Isolation (F-01):**
   Sign in as the staging `editor` account:
   - Visiting `/admin/audit-logs`, `/admin/payments`, `/admin/verification`, `/admin/roles`, `/admin/users`, `/admin/analytics`, `/admin/settings`, `/admin/subscriptions`, `/admin/notifications` redirects server-side to `/admin?error=admin_required` with zero sensitive DB data rendered.
   - Calling `GET /api/admin/verification/document-url`, `POST /api/admin/roles`, and `POST /api/admin/payments/reconcile` returns `403 Forbidden`.
   - Visiting `/admin` shows editorial profile queues only (Paid Revenue, Registered Contributors, and Pending Verifications cards are hidden and not queried).
3. **Distributed Rate Limiter (F-02):**
   - Exceed `POST /api/auth/login` (10 requests / 15 min) across multiple serverless invocations / restarts; verify HTTP `429` + `Retry-After` header and inspect rows in `public.rate_limit_buckets` (or Upstash keys).
4. **Razorpay Webhook Retry & Reconciliation (F-04):**
   - Simulate a failing webhook settlement -> verify `payment_webhook_events.processing_status = 'failed'`, `processing_error` populated, HTTP `500` returned.
   - Re-deliver the same webhook event ID -> verify `claim_razorpay_webhook_event` returns `'reclaimed'`, `attempt_count = 2`, HTTP `200 { "ok": true, "retried": true }`.
   - Re-deliver again -> verify HTTP `200 { "ok": true, "duplicate": true }`.
   - Inspect `/admin/payments` as `admin`/`super_admin` -> confirm the Webhook Reconciliation section accurately reflects event states and allows manual retry of `'failed'` events.
5. **Safe API Error Responses (F-05):**
   - Trigger invalid DB constraint / storage errors -> verify HTTP JSON responses return generic error messages and full diagnostics appear only in server logs.
6. **Supabase Security & Performance Advisors:**
   - Run **Supabase Dashboard → Advisors** on staging and confirm zero unaddressed security errors.
