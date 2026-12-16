# BizNexpedia — Security Checklist (`SECURITY_CHECKLIST.md`)

This checklist defines mandatory security controls across database, API, storage, payments, and frontend layers. Every item must be verified before Phase 12 completion.

---

## 1. Secrets & Environment Hygiene
- [ ] `.env.local` is gitignored and never committed.
- [ ] `.env.example` contains placeholder variable names only (zero real keys/tokens).
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` are never imported in Client Components (`'use client'`) or prefixed with `NEXT_PUBLIC_`.
- [ ] Logs and error responses strip stack traces, SQL errors, and secret tokens in production.

## 2. Authentication & Role-Based Access Control (RBAC)
- [ ] Email verification enabled for new contributor accounts; password reset tokens handled via Supabase Auth PKCE/callback flow.
- [ ] Roles stored in dedicated `user_roles` table (not user-editable `user_profiles` or raw client metadata).
- [ ] Middleware and Server Components validate session via `supabase.auth.getUser()` (not unverified `getSession()`).
- [ ] Every admin API route and server action verifies `admin` or `super_admin` role server-side.
- [ ] Contributors cannot approve, reject, publish, unpublish, suspend, verify, or mutate billing statuses on their own profiles.

## 3. Database & Row Level Security (RLS)
- [ ] RLS enabled on **all** 23 tables (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).
- [ ] Public `anon` role can `SELECT` only profiles where `publication_status = 'published' AND deleted_at IS NULL`.
- [ ] Private columns/tables (`correction_notes`, `payments`, `payment_webhook_events`, `verification_requests`, `verification_documents`, `audit_logs`, `profile_revisions`) are blocked from `anon` access.
- [ ] Database triggers/constraints prevent contributors from updating privileged status columns even if calling Supabase directly.
- [ ] Server-side state machine validates every editorial, publication, payment, verification, and subscription status transition.

## 4. Storage & File Upload Security
- [ ] `profile-media` bucket allows public reads only; uploads restricted to authenticated owners (scoped by `user_id`/`profile_id` path) with MIME type allowlist (`image/jpeg`, `image/png`, `image/webp`) and max file size limit (e.g., 5 MB).
- [ ] `verification-documents` bucket is **private** (`public = false`); accessible only via short-lived signed URLs generated server-side for the owning contributor or verified admins.
- [ ] Document uploads validate MIME type (`application/pdf`, `image/jpeg`, `image/png`) and file size limit (e.g., 10 MB) on the server.

## 5. Input Validation, Output Sanitization & Rate Limiting
- [ ] All API route payloads and Server Actions validated with strict Zod schemas.
- [ ] User-supplied rich text / HTML sanitized or rendered strictly as plain text / structured markdown without `dangerouslySetInnerHTML` XSS vectors.
- [ ] URL fields validated to allow only `http://` and `https://` schemes (blocking `javascript:` / `data:` URIs).
- [ ] Rate limiting enforced on sensitive endpoints (`/api/auth/*`, `/api/payments/*`, `/api/upload`, `/api/analytics/track`, `/api/verification/*`).

## 6. Razorpay Payment & Webhook Security
- [ ] Order amounts computed strictly on the server from `admin_settings`/plan config (never trusting client-submitted prices).
- [ ] Payment verification checks HMAC-SHA256(`order_id|payment_id`, `RAZORPAY_KEY_SECRET`) using constant-time comparison (`crypto.timingSafeEqual`).
- [ ] Webhook handler verifies `X-Razorpay-Signature` against raw request body using `RAZORPAY_WEBHOOK_SECRET`.
- [ ] `payment_webhook_events.razorpay_event_id` UNIQUE constraint guarantees idempotency against duplicate webhook deliveries.
- [ ] Payment success **never** auto-approves editorial status or grants verification badge.

## 7. Operational & Caching Security
- [ ] Private/contributor/admin routes set `Cache-Control: no-store` / `export const dynamic = 'force-dynamic'`.
- [ ] Cron endpoint (`/api/cron/subscriptions`) rejects requests lacking valid `Authorization: Bearer <CRON_SECRET>`.
- [ ] All admin actions, role changes, publication toggles, and verification decisions record immutable entries in `audit_logs`.
