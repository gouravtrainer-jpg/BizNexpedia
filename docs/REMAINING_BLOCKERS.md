# Remaining External Blockers — BizNexPedia Dual Payment Release

**Date:** 2026-12-28  
**Project:** BizNexpedia (`https://biznexpedia.com`)  
**Supabase Reference:** `kgqkvetdhtvlkvktdind`  

---

## Summary of Completed vs Externally Blocked Items

- **Completed Locally & Verified (`PASS`):** Full Dual Payment architecture (`manual`, `razorpay`, `both`), Key ID mismatch guard, tax/GST breakdown, 15-min duplicate order reuse, live `payments.fetch` & `authorized` (`202`) checks, all 6 webhook handlers, Admin Refunds/Reconciliation/Search/Filters/CSV Export, 6 KPIs, `/pricing` dual mode & GST display, `/dashboard/billing` Activation/Expiry dates + printable Receipts, and `31/31` test files (`158/158` tests) + `tsc` + `next lint` + `next build`.
- **Completed on Production Database (`PASS`):** Migration `202612280002_dual_payment_gateway` applied and verified on `kgqkvetdhtvlkvktdind` (`version: 20261228060045`, 17/17 migrations synced, `individual`/`business`/`brand`/`organisation`/`institution`/`doctor` active, RLS `true`).

---

## External Blockers Requiring Owner Dashboard Action

### 1. Hostinger Environment Variables (`PAYMENT_MODE=both` & Razorpay Live/Test Credentials)
- **Status:** `BLOCKED (No Hostinger hPanel / Live Secret Access)`
- **Observed Live State:** `https://biznexpedia.com/api/health` reports `"paymentMode": "manual"`, `"razorpayConfigured": false`, `"webhookConfigured": false`; local `.env.local` has placeholders/empty values for `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET`.
- **Action Required in Hostinger hPanel:** Configure real Razorpay credentials securely (Test keys first for Phase 13 QA, then Live `rzp_live_*` keys for Phase 14 Go-Live), ensuring `RAZORPAY_KEY_ID` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` match identically.

### 2. Razorpay Dashboard Webhook Configuration
- **Status:** `BLOCKED (Requires Razorpay Merchant Dashboard Access)`
- **Action Required:** Configure `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay Webhooks (Test Mode first, then Live Mode) subscribed to `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, and `refund.processed`, using the exact secret stored in `RAZORPAY_WEBHOOK_SECRET`.

### 3. Hostinger Managed Node.js Deployment & Browser Verification
- **Status:** `BLOCKED (No Hostinger API/SSH/hPanel Access & Chrome Remote Debugging Disabled)`
- **Observed State:** Browser DevTools failed to attach to Chrome (`DevToolsActivePort` missing; `chrome://inspect/#remote-debugging` not enabled). No Hostinger CLI/MCP/API token exists in the workspace.
- **Action Required:** Trigger/verify Hostinger deployment of `origin/main` (`npm install && npm run build && npm run start` on Node.js 22 LTS), inspect runtime logs, and optionally enable `chrome://inspect/#remote-debugging` if you want automated browser QA after deployment.

### 4. End-to-End Live Test & Controlled Live Transaction Verification (Phases 13 & 15)
- **Status:** `NOT TESTED (Blocked Until Blockers 1–3 Complete)`
- **Action Required:** After Hostinger deploys with Test keys -> toggle **Both Simultaneous** in `/admin/settings` -> verify one Razorpay Test checkout, failed payment, webhook retry, refund, and manual request on `https://biznexpedia.com`, before switching Hostinger env vars to Live credentials and verifying one controlled low-value real transaction.

### 5. Pre-Existing Supabase Auth Dashboard Warning (`auth_leaked_password_protection`)
- **Status:** `BLOCKED (Requires Supabase Auth Dashboard Toggle)`
- **Observed State:** Supabase Security Advisor reports HaveIBeenPwned leaked-password protection disabled on `kgqkvetdhtvlkvktdind` Auth settings. Enable under **Authentication -> Password Settings** in Supabase Dashboard.
