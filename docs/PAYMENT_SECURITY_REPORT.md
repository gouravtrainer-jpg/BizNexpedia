# Payment Security Report — BizNexPedia Dual Gateway

**Date:** 2026-12-28  
**Project:** BizNexpedia (`kgqkvetdhtvlkvktdind`)  

---

## 1. Security Controls Verified

1. **Zero Client Trust on Pricing, Tax, Duration, or Identity**
   - `POST /api/payments/create-order` and `POST /api/articles/subscriptions/create-order` ignore any client-supplied `amount`, `price`, `taxPercent`, or `userId`.
   - Prices and validity days are read strictly from server DB (`admin_settings` / `categories`), taxes are computed server-side via `calculateTaxBreakdown()`, and ownership is derived strictly from the authenticated session (`ctx.userId`).

2. **Secret Isolation, Matching Keys & Hygiene**
   - `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, and `CRON_SECRET` remain strictly server-side and never appear in client bundles, logs, or `admin_settings`.
   - Added `doRazorpayKeyIdsMatch()` in `src/lib/razorpay/client.ts`: if both `RAZORPAY_KEY_ID` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` are configured and differ, Razorpay initialization fails safely (`hasRazorpayCredentials() === false`, `isRazorpayConfigured() === false`).
   - Verified `.gitignore` excludes `.env`, `.env.local`, and `.env.*` and secret scan across `src/`, `supabase/`, and `tests/` returned zero real credentials.

3. **Cryptographic & Gateway Verification**
   - Razorpay Checkout verification validates constant-time HMAC-SHA256 (`verifyRazorpayPaymentSignature`) AND cross-checks live Razorpay API (`razorpay.payments.fetch`) for exact `order_id`, `amount`, `INR` currency, and `"captured"` status.
   - `authorized`-only payments return HTTP `202` and NEVER grant paid entitlements before capture settlement.
   - Webhooks (`/api/webhooks/razorpay`) verify raw request body HMAC-SHA256 via `timingSafeEqual`, claim events atomically (`claim_razorpay_webhook_event`), and settle state idempotently across out-of-order/duplicate deliveries.

4. **Administrative RBAC, Audit Logging & RLS Verification**
   - Gateway toggles (`/api/admin/settings`), refunds (`/api/admin/payments/refund`), direct reconciliation (`/api/admin/payments/reconcile`), and manual approvals (`/api/admin/subscription-requests/[id]`) enforce `requireAdminApi()`.
   - Cannot disable both payment modes simultaneously (`400`); admins cannot approve their own manual requests (`403`); CSV exports sanitize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).
   - Verified on live `kgqkvetdhtvlkvktdind` after migration `20261228060045`:
     - All 6 payment/subscription tables have RLS enabled (`true`).
     - `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, and `process_razorpay_payment_refunded` execute with `SECURITY DEFINER`, `SET search_path = ''`, and `GRANT EXECUTE` restricted strictly to `service_role`.
     - Zero new Supabase Security Advisor warnings introduced.
