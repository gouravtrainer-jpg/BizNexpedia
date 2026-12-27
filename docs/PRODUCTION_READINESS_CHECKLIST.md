# BizNexpedia — Production Readiness Checklist

Legend: **PASS** (verified), **BLOCKED** (requires external action/approval), **NOT TESTED** (external runtime/browser/credentials unavailable).

---

## 1. Code Readiness
- [x] **PASS** — TypeScript check (`npm run typecheck`) passes with `0` errors.
- [x] **PASS** — ESLint (`npm run lint`) passes with `0` warnings/errors.
- [x] **PASS** — Automated test suite (`npm test`) passes (`30` files, `146/146` tests with mocked external services), including `tests/brand-profile.test.ts` (`6/6`).
- [x] **PASS** — Production build (`npm run build`) succeeds (`45/45` static pages, middleware `96.3 kB`, zero TypeScript/ESLint errors).
- [x] **PASS** — Local production server (`next start -p 3108`) verified cleanly (`Ready in 1230ms`; `/about`, `/contact`, `/privacy`, `/terms`, `/auth/login`, `/robots.txt` `200`; `/dashboard` & `/admin` `307`; `/api/profiles` `401`).
- [x] **PASS** — Brand (`BRD`) enhancement (`BRD-01`) pushed at **`8ebff26`** and **verified live on Hostinger** (`https://biznexpedia.com/profiles/shridha-brandlift-technologies-1871ac` renders `Brand Identity & Story` + `Products, Services & Market Presence`, `/explore` renders `Brand USP`, `/api/health` returns `200`).

## 2. Database Readiness (`kgqkvetdhtvlkvktdind`)
- [x] **PASS** — Project `Nexpediawebsite` (`ap-south-1`, PG `17.12.0.002`) is `ACTIVE_HEALTHY`; all `43` `public` tables have RLS enabled.
- [x] **PASS** — All **`16/16`** production migrations applied and verified through `202612280001_brand_profile_enhancement` (`20261227111131`, explicit owner backup waiver granted).
- [x] **PASS** — `public.categories` has all `6` categories (`IND=27`, `BIZ=6`, `BRD=33`, `ORG=5`, `INS=5`, `DOC=15`, `91` total fields, `0` duplicate fields); `get_public_profiles()` updated & executable; `Shridha BrandLift Technologies` (`dd3c403f-d1e9-4782-ada9-1373c70d3544`) intact; `10` storage policies & `3` buckets intact.

## 3. Security & Storage Readiness
- [x] **PASS** — `.gitignore` and Git history contain zero `.env` secret files or hardcoded tokens.
- [x] **PASS** — CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, and `www` → apex (`308`) verified live on `https://biznexpedia.com`.
- [x] **PASS** — `public.rls_auto_enable()` revoked from `anon`/`authenticated`/`service_role`; `0` duplicate permissive `SELECT` policies; `24` FK indexes active; all 3 Storage buckets & hardened `storage.objects` policies verified on live DB.
- [x] **PASS** — Unauthenticated API guards (`401`) verified live on `/api/profiles`, `PATCH /api/account`, `POST /api/admin/roles`, `/api/cron/subscriptions`.

## 4. Authentication & E2E Readiness
- [x] **PASS** — Auth redirects (`/dashboard`, `/admin`, `/dashboard/profiles/new` → `307` to `https://biznexpedia.com/auth/login`) verified live without `localhost` leakage.
- [ ] **BLOCKED (Manual Dashboard)** — Enable **Leaked Password Protection** (`auth_leaked_password_protection` warning) in Supabase Dashboard → Authentication.
- [ ] **BLOCKED / NOT TESTED** — Live Google OAuth login and authenticated Doctor/Article/Manual Payment UI flows require manual browser smoke testing or enabling Chrome DevTools (`chrome://inspect/#remote-debugging`) with a dedicated test account.

## 5. Payment, Email & Hosting Readiness
- [x] **PASS** — Live `GET https://biznexpedia.com/api/health` confirms `PAYMENT_MODE=manual`, `razorpayConfigured: false`, `databaseReachable: true`, `emailConfigured: true`, `cronConfigured: true`, `rateLimitBackend: "supabase_postgres"`.
- [ ] **BLOCKED (External Panel)** — Internal Hostinger hPanel Node.js logs and scheduled cron delivery (`GET /api/cron/subscriptions`) require checking in Hostinger hPanel.
- [ ] **NOT TESTED** — Live Razorpay checkout/webhooks (intentionally disabled in `manual` mode) and live Resend email delivery.
