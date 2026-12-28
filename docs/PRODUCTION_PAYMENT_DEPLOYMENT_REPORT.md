# Production Payment Deployment Report & Go-Live Checklist

**Date:** 2026-12-28  
**Project:** BizNexpedia (`https://biznexpedia.com`)  
**Supabase Project:** `kgqkvetdhtvlkvktdind` (`ap-south-1`, PostgreSQL 17.12)  

---

## 1. Current Release & Infrastructure Status

| Component | Status | Verified State |
| --- | --- | --- |
| Application Code (`Mode A + Mode B` + Key Mismatch Guard + Admin Ledger/CSV + Receipts) | `PASS` | `typecheck`, `lint`, `31/31` test files (`158/158` tests), `next build` all passed cleanly. |
| Database Migration (`202612280002_dual_payment_gateway`) | `PASS` | Applied to `kgqkvetdhtvlkvktdind` as migration `20261228060045` (`17/17` synced, zero data loss, RLS `true`, zero new security warnings). |
| GitHub Synchronization (`origin/main`) | `READY / PUSHING` | Verified workspace files staged cleanly (`.gitignore` protects `.env*` & dumps). |
| Hostinger Environment Variables (`PAYMENT_MODE=both`, Razorpay Keys, Webhook Secret) | `BLOCKED` | Live `/api/health` currently reports `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false`. |
| Hostinger Production Deployment & Live Transactions | `NOT TESTED` | Pending Hostinger deploy + Razorpay Dashboard keys/webhook setup. |

---

## 2. Production Rollout Steps (Test Mode -> Live Mode)

1. **Deploy Verified `origin/main` to Hostinger (`Node.js 22 LTS`)**
   - Pull `origin/main`, run `npm install`, `npm run build`, and `npm run start`.
   - Keep `PAYMENT_MODE=manual` until Razorpay keys are entered cleanly; verify `GET https://biznexpedia.com/api/health` returns `200 OK`.

2. **Run Razorpay Test Mode End-to-End Verification First**
   - Set Hostinger environment variables securely (never commit to Git):
     - `PAYMENT_MODE=both`
     - `RAZORPAY_KEY_ID=rzp_test_...`
     - `NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...` (must match `RAZORPAY_KEY_ID` identically)
     - `RAZORPAY_KEY_SECRET=...`
     - `RAZORPAY_WEBHOOK_SECRET=...`
     - `CRON_SECRET=...` (16+ chars)
   - Register `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay **Test Mode** Dashboard with events: `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`.
   - Restart Hostinger app, verify `/api/health` shows `paymentMode: "both"`, `razorpayConfigured: true`, `webhookConfigured: true`.
   - In `/admin/settings`, enable both Manual Payment and Razorpay Online Payment (**Both Simultaneous**).
   - Test complete Razorpay Test Mode flows using dedicated QA account: Checkout capture, failed card/UPI, webhook idempotency/retry, Admin `Verify Order`, and Admin `Issue Refund` (`rfnd_*`).

3. **Promote to Razorpay Live Mode**
   - Replace `rzp_test_*` + secrets in Hostinger with **Live** keys (`RAZORPAY_KEY_ID=rzp_live_...`, `NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_...`, Live `RAZORPAY_KEY_SECRET`, Live `RAZORPAY_WEBHOOK_SECRET`) and register `https://biznexpedia.com/api/webhooks/razorpay` under Live Webhooks.
   - Restart Hostinger app and verify `/admin/settings` displays **Live Mode** with zero Key ID mismatch warnings.
   - Run one controlled low-value real transaction, verify active subscription in `/dashboard/billing` + printable receipt, then issue refund from `/admin/payments` if appropriate.
