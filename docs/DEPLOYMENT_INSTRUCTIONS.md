# BizNexpedia — Deployment Instructions (Post-Audit Follow-Up)

- **Website:** `https://biznexpedia.com`
- **Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`)
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)

---

## Current Live Baseline
- **Supabase Database:** All `14` migrations (`initial_schema` through `202612250001_doctor_profile_category` and `202612250002_security_remediation`) are **already applied and verified** on `kgqkvetdhtvlkvktdind`. **No additional SQL migrations are required** for this release.
- **Hostinger Production:** Commit `b29fc9f` is **already deployed and serving `200`** at `https://biznexpedia.com`.

---

## Exact Controlled Deployment Sequence for Local Follow-Up Fixes (`INT-01` & `INT-02` + Docs)

### Step 1 — Pre-Push Verification (Completed)
Confirm `npm run typecheck`, `npm run lint`, `npm test` (`27` files, `130/130` tests), and `npm run build` (`45/45` static pages) pass cleanly without `.env*` secrets tracked in Git.

### Step 2 — Commit & Push Local Updates (Requires Explicit User Approval)
Stage and push the verified follow-up changes (`src/components/forms/doctor-profile-form.tsx`, `src/lib/subscriptions/account-entitlements.ts`, `tests/doctor-profile.test.ts`, and updated `docs/*.md`) to `origin/main`.

### Step 3 — Hostinger Node.js Re-Deploy
1. Let Hostinger auto-deploy (or trigger rebuild/restart in Hostinger hPanel) so commit after `b29fc9f` goes live.
2. Preserve all existing Hostinger environment variables (`NEXT_PUBLIC_APP_URL=https://biznexpedia.com`, Supabase keys, `PAYMENT_MODE=manual`, `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL`). Do **not** switch `PAYMENT_MODE` to `razorpay` until Razorpay keys and webhook secret are configured and verified.
3. Inspect Hostinger runtime logs and verify the scheduled cron job invokes `GET https://biznexpedia.com/api/cron/subscriptions` with `Authorization: Bearer <CRON_SECRET>`.

### Step 4 — Supabase Auth Dashboard Configuration (Manual)
1. Open Supabase Dashboard → `kgqkvetdhtvlkvktdind` → **Authentication → Password Security**.
2. Enable **Leaked Password Protection** (`HaveIBeenPwned`) and enforce strong minimum password requirements (`>= 8` chars).
3. Verify **URL Configuration**: **Site URL** = `https://biznexpedia.com` and **Redirect URLs** includes `https://biznexpedia.com/auth/callback`.

### Step 5 — Post-Deploy Smoke Tests (With Dedicated Test Account)
1. Confirm `GET https://biznexpedia.com/api/health` returns `200` (`"ok": true`, `"databaseReachable": true`).
2. Test Google OAuth login, Doctor 8-section creation/Preview/submission, Admin Doctor review & separate Verification badge behavior, and manual payment proof upload on live `https://biznexpedia.com`.
