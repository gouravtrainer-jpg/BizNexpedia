# BizNexpedia — Production Readiness Checklist

Legend: **PASS** (verified), **BLOCKED** (requires external action/approval), **NOT TESTED** (external runtime/browser/credentials unavailable).

---

## 1. Code Readiness
- [x] **PASS** — TypeScript check (`npm run typecheck`) passes with `0` errors.
- [x] **PASS** — ESLint (`npm run lint`) passes with `0` warnings/errors.
- [x] **PASS** — Automated test suite (`npm test`) passes (**31 / 31** files, **158 / 158** tests with mocked external services), including `tests/dual-payment-gateway.test.ts` (**12 / 12**), `tests/brand-profile.test.ts` (**6 / 6**), and `tests/individual-profile.test.ts` (**6 / 6**).
- [x] **PASS** — Production build (`npm run build`) succeeds (`46 / 46` static & dynamic routes, Middleware `96.3 kB`).
- [x] **PASS** — Local production server (`next start -p 3112`) verified cleanly (`/about`, `/contact`, `/privacy`, `/terms`, `/auth/login`, `/robots.txt` -> `200`; `/dashboard`, `/admin`, `/dashboard/billing`, `/admin/payments` -> `307`; `/api/admin/payments/refund` -> `401`; `/api/webhooks/razorpay` -> `400`).
- [x] **PASS** — Dual Payment release (`03c0c15` + `697fecc`) **pushed to `origin/main` and verified live on Hostinger** (`https://biznexpedia.com/pricing` renders `"Tax-inclusive pricing"` + `"Pay Manually: Verified UPI / Bank Transfer"`, and `POST https://biznexpedia.com/api/admin/payments/refund` exists and returns `HTTP 401`).

## 2. Database Readiness (`kgqkvetdhtvlkvktdind`)
- [x] **PASS** — Project `Nexpediawebsite` (`ap-south-1`, PG `17.12.0.002`) is `ACTIVE_HEALTHY`; all `43 / 43` `public` tables have RLS enabled.
- [x] **PASS** — All **`17 / 17`** production migrations applied and verified through `202612280002_dual_payment_gateway` (`20261228060045`).
- [x] **PASS** — `public.categories` has all `6` categories (`IND=27`, `BIZ=6`, `BRD=33`, `ORG=5`, `INS=5`, `DOC=15`, `91` total fields); all 6 payment tables have RLS `true`; zero new security advisor warnings.

## 3. Security & Storage Readiness
- [x] **PASS** — `.gitignore` and Git commits contain zero `.env*` secret files or hardcoded tokens.
- [x] **PASS** — CSP, HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff` verified live on `https://biznexpedia.com`.
- [x] **PASS** — All `3` Storage buckets (`profile-media`, `article-media`, private `verification-documents`) & `10` `storage.objects` policies verified on live DB.
- [x] **PASS** — Live security guards verified (`401` on `/api/admin/payments/refund` & `/api/admin/payments/reconcile`; `400` on unsigned `/api/webhooks/razorpay`; `307` on `/dashboard/billing` & `/admin/payments`).

## 4. Authentication & E2E Readiness
- [ ] **BLOCKED (Manual Dashboard)** — Enable **Leaked Password Protection** (`auth_leaked_password_protection` warning) in Supabase Dashboard -> Authentication -> Password Settings.
- [ ] **BLOCKED / NOT TESTED** — Automated live browser QA (`chrome://inspect/#remote-debugging`) requires enabling Chrome DevTools remote debugging and testing with a dedicated QA account.

## 5. Payment & Hosting Readiness
- [x] **PASS** — Live `GET https://biznexpedia.com/api/health` confirms `ok: true`, `databaseReachable: true`, `emailConfigured: true`, `cronConfigured: true`, `rateLimitBackend: "supabase_postgres"`, `paymentMode: "manual"`.
- [ ] **BLOCKED (Hostinger & Razorpay Dashboards)** — Set `PAYMENT_MODE=both`, matching `RAZORPAY_KEY_ID` & `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Hostinger hPanel, register `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay Dashboard, enable **Both Simultaneous** in `/admin/settings`, and complete Test-Mode -> Live-Mode verification.
