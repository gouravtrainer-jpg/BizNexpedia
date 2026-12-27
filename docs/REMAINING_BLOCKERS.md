# BizNexpedia — Remaining Blockers & Manual Actions

- **Updated:** 2026-12-27 16:56 IST
- **Project:** BizNexpedia (`https://biznexpedia.com`, `kgqkvetdhtvlkvktdind`)

---

## 1. Completed Release Actions (Brand `BRD`)
- **Database Migration (`202612280001_brand_profile_enhancement.sql`):** Applied & verified live on `kgqkvetdhtvlkvktdind` at version `20261227111131` (`16/16` migrations applied under explicit owner backup waiver; `33` Brand fields `1..33`, `0` duplicates, `Shridha BrandLift Technologies` intact, `43/43` RLS tables, `10` storage policies, `0` new advisor warnings).
- **Local Verification (`30` test files / `146` tests):** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (`45/45` pages) passed cleanly; commit `8ebff26` pushed to `origin/main` and verified live on `https://biznexpedia.com` (`BRAND_NEW_UI=True`, `EXPLORE_NEW_UI=True`, `/api/health` `200`, `GOOGLE_ENABLED=True`).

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
   - **Required Smoke Pass (Using Dedicated QA Account After Migration & Hostinger Deploy):**
     - Login & Google OAuth -> `/dashboard`
     - Brand (`BRD`) 7-section creation -> Logo/Cover/Gallery upload -> Save Draft -> Reload -> Preview -> Edit -> Submit for Review
     - Admin moderation -> Inspect Brand Leadership & Official Sources -> Correction note & Approve -> Public Profile rendering (empty sections hidden, private docs excluded)
     - Regression spot-check on `IND`, `DOC`, `BIZ`, `ORG`, `INS`, Articles, and Manual Payment proof flow.
