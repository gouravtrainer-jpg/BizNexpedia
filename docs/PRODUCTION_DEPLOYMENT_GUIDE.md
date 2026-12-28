# BizNexpedia — Production Deployment & Operations Guide

- **Website:** `https://biznexpedia.com`
- **GitHub:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`)
- **Supabase:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Hosting:** Hostinger Managed Node.js (`engines.node >= 22.0.0`)

---

## Current Verified Deployment Status
1. **Supabase Production (`kgqkvetdhtvlkvktdind`):** All **`17 / 17`** migrations applied live through `20261228060045` (`202612280002_dual_payment_gateway`), preserving all existing users, profiles, articles, subscriptions, `IND`/`BIZ`/`BRD`/`ORG`/`INS`/`DOC` fields (`91` total), `43/43` RLS tables, `3` storage buckets, and `10` policies.
2. **GitHub & Hostinger Live Deployment (`https://biznexpedia.com`):** Latest code & docs pushed to `origin/main` (`03c0c15` / `697fecc`) and **verified live on Hostinger**:
   - `https://biznexpedia.com/pricing` serves updated tax/GST & manual payment badges (`HTTP 200`).
   - `POST https://biznexpedia.com/api/admin/payments/refund` is live (`HTTP 401` unauthenticated).
   - Security headers (`HSTS`, `XFO: DENY`, `nosniff`, `CSP`) and `GET /api/health` (`HTTP 200`, `databaseReachable: true`, `paymentMode: "manual"`, `emailConfigured: true`, `cronConfigured: true`) are confirmed live.

---

## Final External Steps to Activate Razorpay Online Checkout

### Step 1 — Set Razorpay Environment Variables in Hostinger hPanel (Never Commit Secrets)
Add in Hostinger Environment Settings (**Test Mode keys first**, then replace with **Live Mode keys** after Stage 1 QA passes):
- `PAYMENT_MODE=both`
- `RAZORPAY_KEY_ID` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` (exact identical Key ID)
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `CRON_SECRET` (if unset, 16+ characters)
Preserve all existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, and `NEXT_PUBLIC_APP_URL=https://biznexpedia.com` values, then **Restart** the Hostinger Node.js app.

Confirm `GET https://biznexpedia.com/api/health` returns `"paymentMode": "both"`, `"razorpayConfigured": true`, and `"webhookConfigured": true`.

### Step 2 — Configure Razorpay Webhook
In Razorpay Dashboard -> **Webhooks** (Test Mode first, then Live Mode):
- **Webhook URL:** `https://biznexpedia.com/api/webhooks/razorpay`
- **Secret:** Same string configured in `RAZORPAY_WEBHOOK_SECRET`
- **Events:** `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`

### Step 3 — Enable Both Modes in `/admin/settings` & Run QA
1. Sign in as Admin at `https://biznexpedia.com/admin/settings`, click **Both Simultaneous**, confirm **Key Mode** (`Test Mode` then `Live Mode`) shows zero mismatch warnings, and save.
2. Execute Test-Mode checkout, failed payment, webhook retry, refund, and manual request on `/dashboard/billing` & `/admin/payments` before promoting Live `rzp_live_*` keys for controlled final verification.

### Step 4 — Supabase Dashboard Auth Hardening (Manual)
In Supabase Dashboard (`kgqkvetdhtvlkvktdind`) -> **Authentication -> Password Settings**, enable **Leaked Password Protection**.
