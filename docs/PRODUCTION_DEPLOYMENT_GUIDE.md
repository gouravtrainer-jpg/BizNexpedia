# BizNexpedia — Production Deployment & Operations Guide

- **Website:** `https://biznexpedia.com`
- **GitHub:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`)
- **Supabase:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Hosting:** Hostinger Managed Node.js (`engines.node >= 22.0.0`)

---

## Current Deployment Status
1. **Supabase Production (`kgqkvetdhtvlkvktdind`):** All **`15/15`** migrations applied and verified (`20261216233556_initial_schema` through `20261226203207_202612270001_individual_profile_enhancement`), preserving `IND` (`27` fields), `BIZ` (`6`), `BRD` (`5`), `ORG` (`5`), `INS` (`5`), and `DOC` (`15`), `43/43` RLS tables, and `get_public_profiles()`.
2. **GitHub `origin/main` & Release Sync:** Syncing verified `INT-01`, `INT-02`, Individual Profile Enhancement (`IND-01`), `202612270001_individual_profile_enhancement.sql`, `tests/individual-profile.test.ts` (`28` files / `136` tests green), and release docs via `git commit` + `git push origin main`.
3. **Hostinger Node.js:** Serves `https://biznexpedia.com` (`GET /api/health` returns `200`, `databaseReachable: true`, `paymentMode: "manual"`, `emailConfigured: true`, `cronConfigured: true`). Rebuild/redeploy on Hostinger after `origin/main` push completes.

---

## Remaining Post-Push Steps

### Step 1 — Hostinger Build & Deploy on `main`

Push to `origin/main` cleanly (no force-push).

### Step 2 — Hostinger Re-Deploy & Log Inspection
1. Deploy updated `main` via Hostinger Managed Node.js workflow while preserving all existing environment variables ([ENVIRONMENT_CONFIGURATION.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/ENVIRONMENT_CONFIGURATION.md)).
2. Keep `PAYMENT_MODE=manual` until Razorpay keys (`NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) are configured and tested.
3. Inspect Hostinger runtime logs and verify scheduled cron hits `GET https://biznexpedia.com/api/cron/subscriptions` with `Authorization: Bearer <CRON_SECRET>`.

### Step 3 — Supabase Dashboard Auth & Backup Settings (Manual)
1. **Authentication → Password Security:** Enable **Leaked Password Protection** (`HaveIBeenPwned`) and enforce strong minimum password requirements (`>= 8` chars).
2. **Authentication → URL Configuration:** Confirm **Site URL** = `https://biznexpedia.com` and **Redirect URLs** includes `https://biznexpedia.com/auth/callback` (and Google provider callback `https://kgqkvetdhtvlkvktdind.supabase.co/auth/v1/callback`).
3. **Database Backups:** Since Supabase Free plan displays `LAST BACKUP: No backups`, schedule regular manual `pg_dump` exports prior to future schema work.

### Step 4 — Live Authenticated QA Smoke Pass (Dedicated Test Account)
Using a dedicated test account (never real customer records or live transactions), test:
- Email/password & Google OAuth login (`https://biznexpedia.com/dashboard` / `/admin`, never `localhost`)
- Doctor 8-section form, **Preview Profile**, draft/edit, photo upload, submission, Admin review/approval, separate verification status, and public `Physician` / `/categories/doctor` rendering
- Existing `IND`/`BIZ`/`BRD`/`ORG`/`INS` profiles, Articles, and Manual Payment proof upload
