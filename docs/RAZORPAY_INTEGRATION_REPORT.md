# Razorpay Dual Payment Gateway Integration Report

**Date:** 2026-12-28  
**Project:** BizNexpedia (`kgqkvetdhtvlkvktdind`)  

---

## 1. Architecture Overview

BizNexPedia supports all three configured modes (`manual`, `razorpay`, `both`) controlled jointly by server environment variables (`PAYMENT_MODE`) and Admin-managed DB settings (`admin_settings` key `payment_gateway_config`):

1. **Mode A — Manual Payment (UPI / Bank Transfer)**
   - Preserved end-to-end (`src/app/api/subscription-requests/route.ts`, `src/lib/subscriptions/manual-requests.ts`, `src/components/payments/manual-subscription-request-card.tsx`).
   - Admins review open requests on `/admin/payments` with 4 decisions: **Mark Under Review** (`under_review`), **Request Info** (`more_info_required`), **Approve** (`approved`), and **Reject** (`rejected`).
   - Contributors notified of `more_info_required` can update and resubmit their request on `/dashboard/billing` without losing audit history.

2. **Mode B — Razorpay Online Payment**
   - Supports both Account Subscriptions (`/api/articles/subscriptions/create-order` -> `/verify`) and Profile Listing Plans (`/api/payments/create-order` -> `/verify`).
   - Verifies server `RAZORPAY_KEY_ID` === `NEXT_PUBLIC_RAZORPAY_KEY_ID` via `doRazorpayKeyIdsMatch()`, validates Test vs Live key mode (`getRazorpayKeyMode()`), calculates authoritative plan prices + GST server-side (`calculateTaxBreakdown()`), and reuses pending orders created within 15 minutes.
   - Server verification validates HMAC-SHA256 signature + calls `razorpay.payments.fetch(paymentId)` checking matching `order_id`, `amount`, `INR` currency, and `"captured"` status. `authorized` payments return HTTP `202` and wait for webhook capture confirmation.

---

## 2. Complete Inventory of Changed & New Files

### Database & Types
- `supabase/migrations/202612280002_dual_payment_gateway.sql` (**applied & verified on `kgqkvetdhtvlkvktdind` as version `20261228060045`**)
- `src/types/database.ts` (`PaymentGatewayMode`, `PaymentGatewayConfig`, `"more_info_required"`, optional gateway/refund fields)

### Server Libraries & Validation
- `src/lib/razorpay/client.ts` (`PAYMENT_MODE="both"`, `doRazorpayKeyIdsMatch()`, `getRazorpayKeyMode()`)
- `src/lib/razorpay/gateway-settings.ts` (`getPaymentGatewayConfig()`, `getEffectivePaymentGatewaySettings()`, `calculateTaxBreakdown()`, `safeGetRazorpayKeyId()`)
- `src/lib/razorpay/webhook-processor.ts` (all 6 lifecycle events + capture/failure/refund notifications)
- `src/lib/subscriptions/manual-requests.ts` (`more_info_required` review & contributor resubmission + `manualEnabled` gating)
- `src/lib/validation/schemas.ts` (`adminPaymentGatewayConfigSchema`, `adminPaymentRefundSchema`, `"more_info_required"` decision)

### API Endpoints
- `src/app/api/admin/settings/route.ts` (`mode: "payment_gateway_config"`)
- `src/app/api/admin/payments/refund/route.ts` (Admin Razorpay refund processing + DB RPC + audit/notification)
- `src/app/api/admin/payments/reconcile/route.ts` (Direct Razorpay order reconciliation `{ scope, paymentId }` + failed webhook retry `{ eventId }`)
- `src/app/api/articles/subscriptions/create-order/route.ts`
- `src/app/api/articles/subscriptions/verify/route.ts`
- `src/app/api/payments/create-order/route.ts`
- `src/app/api/payments/verify/route.ts`
- `src/app/api/subscription-requests/route.ts`
- `src/app/api/webhooks/razorpay/route.ts`

### Public, Customer & Admin UI
- `src/app/(public)/pricing/page.tsx` (Displays GST/tax status, 365-day duration, and active Manual/Razorpay methods)
- `src/components/admin/payment-gateway-settings-panel.tsx` (Presets for `Manual Only`, `Razorpay Only`, `Both Simultaneous`, independent checkboxes, GST %, Key ID mismatch/webhook diagnostics)
- `src/components/admin/admin-payments-ledger.tsx` (Search by customer/email/order/payment/refund ID, status/scope filters, inline actions, formula-safe CSV export)
- `src/components/admin/admin-payment-actions.tsx` (Verify Order & Issue Refund inline actions)
- `src/components/admin/manual-payment-settings-panel.tsx`
- `src/components/admin/manual-subscription-request-actions.tsx` (`Request Info` / `more_info_required` button)
- `src/app/(admin)/admin/settings/page.tsx`
- `src/app/(admin)/admin/payments/page.tsx` (6 KPIs, open manual queue, interactive ledger, webhook monitor)
- `src/components/payments/razorpay-checkout-button.tsx` (`modal.ondismiss`, `202` pendingCapture, failure feedback)
- `src/components/payments/manual-subscription-request-card.tsx`
- `src/components/payments/payment-receipt-button.tsx` (Printable transaction receipt window)
- `src/components/shared/status-badges.tsx`
- `src/app/(contributor)/dashboard/billing/page.tsx` (Option A + Option B dual checkout, Activation/Expiration dates, receipt action)

### Automated Tests
- `tests/dual-payment-gateway.test.ts` (**12 / 12** tests passing)
