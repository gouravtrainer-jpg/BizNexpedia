# BizNexPedia Payment System Audit

**Project:** BizNexpedia (`https://biznexpedia.com`)  
**Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia` (Branch: `main`)  
**Supabase Reference:** `kgqkvetdhtvlkvktdind` (`ap-south-1`, PostgreSQL 17.12)  
**Audit Date:** 2026-12-28  

---

## 1. Executive Summary

BizNexPedia already operated a working **Manual Payment workflow (`Mode A`)** alongside partial server-side Razorpay infrastructure (`payments`, `article_payments`, `subscriptions`, `article_subscriptions`, `payment_webhook_events`, atomic PostgreSQL settlement RPCs, and subscription expiry cron). Dual-gateway operation (`manual`, `razorpay`, and `both`) plus Key ID mismatch checks, Admin search/CSV ledger, printable customer receipts, and pricing GST visibility have now been completed and verified locally, and migration `202612280002_dual_payment_gateway` has been applied to production Supabase `kgqkvetdhtvlkvktdind`.

### Findings Resolved in Code & Database

| ID | Category | Finding Before Integration | Resolution Implemented |
| --- | --- | --- | --- |
| `PAY-01` | Gateway Modes | `PAYMENT_MODE` only accepted `manual` or `razorpay` — no `both` mode and no independent Admin DB toggles. | Added `"both"` mode in `src/lib/razorpay/client.ts` plus `payment_gateway_config` (`manual_enabled`, `razorpay_enabled`, `tax_percent`) in `src/lib/razorpay/gateway-settings.ts` and `/admin/settings` (with `Manual Only` / `Razorpay Only` / `Both Simultaneous` presets). |
| `PAY-02` | Manual Correction Workflow | Admin could mark `under_review`, `approved`, or `rejected`, but lacked `more_info_required` request-clarification workflow and contributor resubmission. | Extended `subscription_requests` (`more_info_required` check constraint applied in `20261228060045`), `reviewManualSubscriptionRequest()`, `ManualSubscriptionRequestActions`, and `ManualSubscriptionRequestCard`. |
| `PAY-03` | Key & Order Verification | Missing verification that `RAZORPAY_KEY_ID` matches `NEXT_PUBLIC_RAZORPAY_KEY_ID`, and `/verify` trusted HMAC signature alone without checking live gateway state. | Added `doRazorpayKeyIdsMatch()` fail-safe + `razorpay.payments.fetch(paymentId)` cross-checks returning HTTP `202` (`pendingCapture`) on `authorized` payments without granting subscriptions prematurely. |
| `PAY-04` | Order Duplication | Repeated clicks created multiple pending Razorpay orders for the same plan/amount. | Added 15-minute open-order reuse in both `/api/payments/create-order` and `/api/articles/subscriptions/create-order`. |
| `PAY-05` | Tax Calculation & Pricing | No configurable GST/tax percentage at gateway level or pricing-page visibility. | Added server-side `calculateTaxBreakdown(basePaise, taxPercent)` and updated `/pricing` and `/dashboard/billing` to display plan duration, taxes, and supported modes. |
| `PAY-06` | Webhook Coverage | Only handled `payment.captured`, `payment.failed`, `refund.processed`; missed `payment.authorized`, `order.paid`, and `refund.created`. | Extended `src/lib/razorpay/webhook-processor.ts` and `src/app/api/webhooks/razorpay/route.ts` to cover all 6 events idempotently. |
| `PAY-07` | Admin Console, Refunds & Export | No search/filter/CSV export, only 4 KPIs, and no Admin refund or direct order reconciliation UI/API. | Added `POST /api/admin/payments/refund`, direct `{ scope, paymentId }` in `POST /api/admin/payments/reconcile`, 6 KPI cards, search/status/scope filtering, and formula-escaped CSV export via `<AdminPaymentsLedger />`. |
| `PAY-08` | Billing History & Receipts | Missing activation date summary and printable transaction receipts on `/dashboard/billing`. | Added activation/expiration summary, Option A/B headers, `PaymentStatusBadge` `gatewayStatus` support, and printable `<PaymentReceiptButton />`. |

---

## 2. Live Production Database State (`kgqkvetdhtvlkvktdind`)

Verified directly via Supabase MCP after migration `20261228060045` (`202612280002_dual_payment_gateway`):
- **Applied Migrations:** `17 / 17` synced.
- **Preserved Existing Data:** `article_subscriptions = 2`, `subscription_requests = 1`, `payments = 0`, `article_payments = 0`, `subscriptions = 0`, `payment_webhook_events = 0`.
- **Verified Schema Updates:**
  - `payments` & `article_payments` extended with `gateway_status`, `receipt`, `reconciled_at`, `refund_reason`, `refunded_at`, `refunded_by`.
  - `subscription_requests_status_check` updated to permit `('pending', 'under_review', 'more_info_required', 'approved', 'rejected')`.
  - Indexes created: `idx_payments_refunded_by`, `idx_article_payments_refunded_by`.
  - `admin_settings` seeded cleanly with `payment_gateway_config = {"tax_percent": 0, "manual_enabled": true, "razorpay_enabled": false}`.
  - RLS enabled (`true`) across all 6 payment & subscription tables.
- **Live Site Health (`https://biznexpedia.com/api/health`):** HTTP `200`, `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false` (awaiting Git push, Hostinger deployment, and Razorpay credentials).
