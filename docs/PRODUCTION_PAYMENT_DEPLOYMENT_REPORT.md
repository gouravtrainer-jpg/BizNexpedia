# Production Payment Deployment Report & Go-Live Checklist

**Date:** 2026-12-28  
**Project:** BizNexpedia (`https://biznexpedia.com`)  
**Supabase Project:** `kgqkvetdhtvlkvktdind` (`ap-south-1`, PostgreSQL 17.12)  

---

## 1. Current Release & Infrastructure Status

| Component | Status | Verified State |
| --- | --- | --- |
| Application Code (`Mode A + Mode B` + Key Mismatch Guard + Admin Ledger/CSV + Receipts) | **PASS** | `typecheck`, `lint`, `31/31` test files (`158/158` tests), `next build`, and local `next start` server checks passed cleanly. |
| Database Migration (`202612280002_dual_payment_gateway`) | **PASS** | Applied to `kgqkvetdhtvlkvktdind` as migration `20261228060045` (`17/17` synced, zero data loss, RLS `true`, zero new security warnings). |
| GitHub & Hostinger Deployment | **PASS** | Code pushed to `origin/main` (`03c0c15`/`697fecc`) and **verified live on Hostinger** (`/pricing` GST badge live; `/api/admin/payments/refund` -> `401`). |
| Hostinger Environment Variables (`PAYMENT_MODE=both`, Razorpay Keys, Webhook Secret) | **BLOCKED** | Live `/api/health` still reports `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false`. |
| Razorpay Live / Test Mode Transactions & Webhook Delivery | **NOT TESTED** | Pending Hostinger env setup + Razorpay Dashboard webhook registration. |

---

## 2. Final Activation Steps (Test Mode -> Live Mode)

1. Set Razorpay **Test Mode** credentials in Hostinger (`PAYMENT_MODE=both`, matching `RAZORPAY_KEY_ID` & `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`), restart Hostinger Node.js app, and confirm `/api/health` reports `paymentMode: "both"`, `razorpayConfigured: true`, `webhookConfigured: true`.
2. Register `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay Test Webhooks (`payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`).
3. Toggle **Both Simultaneous** in `/admin/settings` and complete Test-Mode Checkout, failed payment, webhook retry, and refund checks.
4. Promote Hostinger env vars to **Live Mode** `rzp_live_*` credentials and register the Live Webhook, then verify one authorized low-value transaction + receipt + refund if appropriate.
