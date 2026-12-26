# BizNexpedia — Remaining Blockers & Manual Actions

- **Updated:** 2026-12-27 02:04 IST
- **Project:** BizNexpedia (`https://biznexpedia.com`, `kgqkvetdhtvlkvktdind`)

---

## 1. Resolved Items
- **Database Migration (`202612270001_individual_profile_enhancement.sql`):** Applied & verified on `kgqkvetdhtvlkvktdind` (`20261226203207`, `15/15` migrations live, `27` IND fields active, existing data & RLS preserved).
- **GitHub Sync & Live Hostinger Rollout (`c124bcd`):** Committed & pushed cleanly to `origin/main` (`c124bcd087a6482711153667fe595cdc91debc09`), and Hostinger live site rebuilt cleanly (`https://biznexpedia.com/profiles/vaibhav-gadhave-734518` renders enhanced `IND` UI markers; all `17` live routes & `/api/health` return `200`).

---

## 2. Supabase Auth Security Settings (`AUTH-01` — Manual Dashboard)

1. **Leaked Password Protection & OAuth Dashboard Verification**
   - **Status:** **BLOCKED** (`get_advisors` confirms `auth_leaked_password_protection` `WARN` is still disabled live; Supabase MCP cannot read or mutate Auth password, Site URL, Redirect URL, or Google provider dashboard settings).
   - **Required Actions in Supabase Dashboard (`kgqkvetdhtvlkvktdind`):**
     - **Authentication → Sign In / Password Settings:** Enable **Leaked Password Protection** (`HaveIBeenPwned.org`) and require minimum length `>= 8` with complexity.
     - **Authentication → URL Configuration:** Verify **Site URL** = `https://biznexpedia.com` and **Redirect URLs** includes `https://biznexpedia.com/auth/callback`.
     - **Authentication → Sign In / Providers → Google:** Verify Google OAuth is enabled and callback URL is `https://kgqkvetdhtvlkvktdind.supabase.co/auth/v1/callback`.

---

## 3. Hostinger Rebuild & Live Authenticated E2E QA (`QA-LIVE-01`)

2. **Hostinger hPanel Deployment & Runtime Log Verification**
   - **Status:** Depends on Hostinger hPanel (no Hostinger API/SSH/MCP integration in this environment). After `git push origin main`, trigger/verify Hostinger Node.js 22 build (`npm install`, `npm run build`, `npm run start`), inspect build/runtime logs, verify `CRON_SECRET` cron execution, and preserve `PAYMENT_MODE=manual`.

3. **Authenticated Browser E2E QA (`NOT TESTED`)**
   - **Status:** No Chrome DevTools debugging session (`DevToolsActivePort` missing) and no dedicated non-founder QA contributor/admin account credentials exist locally.
   - **Required Smoke Pass (Using Dedicated QA Account After Hostinger Deploy):**
     - Login & Google OAuth -> `/dashboard`
     - Individual (`IND`) 8-section creation -> Photo upload -> Save Draft -> Reload -> Preview -> Edit -> Submit for Review
     - Admin moderation -> Inspect IND fields -> Correction note & Approve -> Public Profile rendering (empty sections hidden, private fields excluded)
     - Regression spot-check on `DOC`, `BIZ`, `BRD`, `ORG`, `INS`, Articles, and Manual Payment proof flow.
