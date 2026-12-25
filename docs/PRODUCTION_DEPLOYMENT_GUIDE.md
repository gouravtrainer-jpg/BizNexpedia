# BizNexpedia — Production Deployment Guide (Controlled Release)

- **Website:** `https://biznexpedia.com`
- **GitHub:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`)
- **Supabase:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12`)
- **Hosting:** Hostinger Managed Node.js (Node.js `22+`)

> [!IMPORTANT]
> **Database migrations MUST be applied BEFORE (or simultaneously with) deploying the updated Next.js build** so the `doctor` category and hardened RLS policies exist before users submit Doctor profiles.

---

## Step 1 — Confirm Production Backup & Pre-Flight Checks
1. In **Supabase Dashboard → `kgqkvetdhtvlkvktdind` → Database → Backups**, verify a fresh point-in-time / daily snapshot exists before applying DDL.
2. Confirm local validation passes:
   - `npm run typecheck` (`0` errors)
   - `npm run lint` (`0` warnings/errors)
   - `npm test` (`27` files, `129/129` tests)
   - `npm run build` (`45/45` static pages)

## Step 2 — Commit & Push Release to GitHub (`main`)
Stage and commit all verified changes on `main` (never commit `.env`, `.env.local`, or `.env.production`):
1. Doctor profile feature (`src/`, `supabase/migrations/202612250001_doctor_profile_category.sql`, `supabase/seed.sql`, `tests/doctor-profile.test.ts`)
2. Stabilization bug fixes & regression tests (`BUG-01` through `BUG-05`, `tests/stabilization-regression.test.ts`)
3. Security remediation migration (`supabase/migrations/202612250002_security_remediation.sql`) and verification script (`docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql`)
4. Release documentation (`docs/*.md`)

Push to `origin/main` and confirm `HEAD == origin/main`.

## Step 3 — Apply Pending Supabase Migrations (In Exact Order)
Apply forward-only migrations to `kgqkvetdhtvlkvktdind` (never drop tables or truncate data):
1. **[supabase/migrations/202612250001_doctor_profile_category.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250001_doctor_profile_category.sql)**
   - Adds the `doctor` category (`DOC` prefix, free base listing), seeds 15 Doctor fields (keeping registration number/council & declaration `is_public = FALSE`), and updates `get_public_profiles()`.
2. **[supabase/migrations/202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql)**
   - Revokes `EXECUTE` on `public.rls_auto_enable()`, masks `user_id` in public article engagement RPCs, hardens `article_reviews`/`article_comments`/`articles`/`user_profiles`/`profiles`/`storage.objects` RLS, consolidates 12 duplicate `SELECT` policy sets, and adds 24 covering FK indexes.

## Step 4 — Verify Database State Post-Migration
1. Run Section A (read-only metadata & ACL checks) and Section B (`BEGIN ... ROLLBACK` role-simulated tests) from [docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql).
2. Re-run Supabase Advisors (`get_issues`) and verify:
   - `public.rls_auto_enable()` is cleared from `0028` / `0029`.
   - `0006` (`multiple_permissive_policies`) has `0` findings.
   - `0001` (`unindexed_foreign_keys`) has `0` findings.
   - `public.categories` has `6` active rows (`IND`, `BIZ`, `BRD`, `ORG`, `INS`, `DOC`).

## Step 5 — Configure Supabase Auth & Hostinger Environment
1. **Supabase Dashboard → Authentication:**
   - Set **Site URL** to `https://biznexpedia.com`.
   - Ensure **Redirect URLs** includes `https://biznexpedia.com/auth/callback`.
   - Verify **Google OAuth** provider credentials and callback `https://kgqkvetdhtvlkvktdind.supabase.co/auth/v1/callback`.
   - Enable **Leaked Password Protection** (HaveIBeenPwned) and strong password requirements (`>= 8` chars, mixed character classes).
2. **Hostinger Managed Node.js Environment Variables:**
   - Verify all variables from [docs/ENVIRONMENT_CONFIGURATION.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/ENVIRONMENT_CONFIGURATION.md) (`NEXT_PUBLIC_APP_URL=https://biznexpedia.com`, Supabase keys, `PAYMENT_MODE`, `CRON_SECRET`, optional Resend & Razorpay `NEXT_PUBLIC_RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`).
3. **Hostinger Cron:**
   - Confirm daily scheduled call to `https://biznexpedia.com/api/cron/subscriptions` with `Authorization: Bearer <CRON_SECRET>`.

## Step 6 — Deploy to Hostinger & Run Live Smoke Tests
1. Trigger Hostinger Node.js build/deploy from `main` (`npm install`, `npm run build`, `npm run start`).
2. Verify `GET https://biznexpedia.com/api/health` returns `200` with `"ok": true, "databaseReachable": true`.
3. Run live smoke tests on `https://biznexpedia.com`:
   - Homepage, `/explore`, `/articles`, `/categories/doctor`, `/robots.txt`, `/sitemap.xml`
   - Email/password login + Google OAuth login (confirming redirect lands on `https://biznexpedia.com/dashboard` or `/admin`, never `localhost`)
   - Logout (`POST /api/auth/signout` lands on `https://biznexpedia.com/auth/login`)
   - Account settings save (`PATCH /api/account`)
   - Doctor profile creation/submission + admin review panel (confirming medical registration fields remain hidden on public `/profiles/[slug]`)
   - Manual payment request + proof upload + admin review (and Razorpay test mode if switched to `PAYMENT_MODE=razorpay`)

## Recovery / Rollback Notes
- **App rollback:** Re-deploy previous commit `fd6e31d` on Hostinger if a UI regression occurs.
- **Database safety:** Both `202612250001` and `202612250002` are strictly additive / policy-hardening migrations with zero destructive `DROP TABLE` or `DELETE` statements. If any policy needs adjustment, apply a targeted forward-only `DROP POLICY` / `CREATE POLICY` migration rather than resetting or rolling back production data.
