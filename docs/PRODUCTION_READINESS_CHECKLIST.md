# BizNexpedia — Production Readiness Checklist

Legend: **PASS** (verified), **BLOCKED** (requires external action/approval), **NOT TESTED** (external runtime/browser unavailable).

---

## 1. Code Readiness
- [x] **PASS** — TypeScript check (`npm run typecheck`) passes with 0 errors.
- [x] **PASS** — ESLint (`npm run lint`) passes with 0 warnings/errors.
- [x] **PASS** — Automated test suite (`npm test`) passes (`27` files, `129/129` tests).
- [x] **PASS** — Production build (`npm run build`) succeeds (`45/45` static pages, clean bundle).
- [x] **PASS** — Local production server (`npm run start`) starts cleanly; static/auth/redirect routes respond as expected.
- [ ] **BLOCKED** — Local changes (Doctor profile, stabilization fixes, migrations, docs) are **not committed or pushed** to `origin/main` yet (awaiting approval).

## 2. Database Readiness (`kgqkvetdhtvlkvktdind`)
- [x] **PASS** — Project `Nexpediawebsite` (`ap-south-1`, PG `17.12`) is `ACTIVE_HEALTHY`; all 43 `public` tables have RLS enabled.
- [x] **PASS** — Extensions (`pg_trgm`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`) are isolated in `extensions` schema.
- [ ] **BLOCKED** — [202612250001_doctor_profile_category.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250001_doctor_profile_category.sql) is **pending** on production (`categories` has 5 rows, missing `doctor`).
- [ ] **BLOCKED** — [202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql) is **pending** on production.
- [ ] **BLOCKED** — Pre-migration database backup / snapshot verification required before applying migrations.

## 3. Security Readiness
- [x] **PASS** — `.gitignore` and full Git history contain zero `.env` secret files or hardcoded tokens.
- [x] **PASS** — CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, and `www` → apex HTTPS redirect configured in `next.config.ts`.
- [x] **PASS** — `account_type` self-escalation and `0.0.0.0` signout redirect closed in application code.
- [ ] **BLOCKED** — Production `rls_auto_enable()`, `article_reviews`/`article_comments` RLS guards, `articles` `INSERT`/`author_profile_id` locks, `user_profiles` triggers, Storage locks, and 24 FK indexes await `202612250002` deployment.

## 4. Authentication Readiness
- [x] **PASS** — Registration, login, forgot-password, signout, and `/auth/callback` origin checks verified in automated tests.
- [ ] **BLOCKED** — Enable **Leaked Password Protection** (`auth_leaked_password_protection` warning) and password strength requirements in Supabase Dashboard → Authentication.
- [ ] **BLOCKED / NOT TESTED** — Verify Supabase **Site URL** (`https://biznexpedia.com`), **Redirect URLs** (`https://biznexpedia.com/auth/callback`), and Google OAuth provider credentials in Supabase Dashboard, then test live login on `https://biznexpedia.com`.

## 5. Payment Readiness
- [x] **PASS** — `PAYMENT_MODE=manual` active; manual UPI/bank request flow, UTR duplicate index, proof storage path validation, and admin review verified in tests.
- [x] **PASS** — Razorpay HMAC signature verification, webhook idempotency (`claim_razorpay_webhook_event`), and refund handling verified with mocked tests.
- [ ] **NOT TESTED** — Live Razorpay checkout/webhooks (unconfigured while `PAYMENT_MODE=manual`).

## 6. Email & Cron Readiness
- [x] **PASS** — Missing `RESEND_API_KEY` / `EMAIL_FROM` degrades gracefully to in-app notifications without crashing signup/editorial/contact flows.
- [x] **PASS** — `/api/cron/subscriptions` uses constant-time `CRON_SECRET` Bearer verification.
- [ ] **BLOCKED** — Configure `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL`, and Hostinger cron job hitting `/api/cron/subscriptions` with `Authorization: Bearer <CRON_SECRET>`.

## 7. Hosting Readiness (Hostinger Managed Node.js)
- [x] **PASS** — `engines.node >= 22.0.0`, `outputFileTracingRoot`, `npm run build`, and `npm run start` verified.
- [ ] **BLOCKED** — Verify all required environment variables in Hostinger control panel (see [ENVIRONMENT_CONFIGURATION.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/ENVIRONMENT_CONFIGURATION.md)) and deploy updated `main` branch **after** applying DB migrations.
