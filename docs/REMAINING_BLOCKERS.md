# Remaining External Blockers — BizNexPedia Dual Payment Release

**Date:** 2026-12-28  
**Project:** BizNexpedia (`https://biznexpedia.com`)  
**Supabase Reference:** `kgqkvetdhtvlkvktdind`  

---

## Completed Items Summary (`PASS`)

- **Source Code, Build & Automated Suite:** All checks passed (`npm run typecheck`, `npm run lint`, `31/31` test files / `158/158` tests, `npm run build` `46/46` routes, local `next start` probe).
- **Supabase Production DB (`kgqkvetdhtvlkvktdind`):** `17/17` migrations synced (`20261228060045`), `43/43` RLS tables, `3` storage buckets + `10` policies, all `6` profile categories active (`IND=27`, `BIZ=6`, `BRD=33`, `ORG=5`, `INS=5`, `DOC=15`), existing data preserved.
- **GitHub & Hostinger App Rollout:** Pushed to `origin/main` and verified live on `https://biznexpedia.com` (`/pricing` updated GST/manual badges live; `POST /api/admin/payments/refund` -> `401` confirming new routes live; `HSTS`/`XFO`/`nosniff`/`CSP` headers active).

---

## Remaining External Dashboard Blockers

### 1. Hostinger Environment Variables (`PAYMENT_MODE=both` & Razorpay Keys)
- **Status:** **BLOCKED** (Requires Hostinger hPanel Access)
- **Observed Live State:** `GET https://biznexpedia.com/api/health` currently reports `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false`.
- **Action Required:** Configure `PAYMENT_MODE=both`, matching `RAZORPAY_KEY_ID` & `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` in Hostinger hPanel (Test keys first, then Live `rzp_live_*` keys), then restart the Node.js app.

### 2. Razorpay Dashboard Webhook Configuration
- **Status:** **BLOCKED** (Requires Razorpay Merchant Dashboard Access)
- **Action Required:** Add `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay Webhooks (Test Mode first, then Live Mode) subscribed to `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, and `refund.processed` using the same secret set in `RAZORPAY_WEBHOOK_SECRET`.

### 3. Live Razorpay Test-Mode / Live-Mode Transactions & Authenticated Browser QA
- **Status:** **NOT TESTED** / **BLOCKED** (Requires Blockers 1 & 2 + QA session or `chrome://inspect/#remote-debugging`)
- **Action Required:** After activating Test-Mode keys on Hostinger and enabling **Both Simultaneous** in `/admin/settings`, verify one Test checkout, failed payment, webhook retry, refund, and manual flow, then switch Hostinger to Live keys and run a controlled low-value check.

### 4. Supabase Auth Dashboard Setting (`auth_leaked_password_protection`)
- **Status:** **BLOCKED** (Requires Supabase Dashboard Toggle)
- **Action Required:** Enable **Leaked Password Protection** under `kgqkvetdhtvlkvktdind` -> Authentication -> Password Settings.
