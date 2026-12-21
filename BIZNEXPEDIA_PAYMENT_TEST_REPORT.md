# BizNexpedia — Payment Test Report (Phase 5)

**Intended Staging Project Ref:** `zwzklaldvakikacqhsrd`  
**Active Connected MCP Ref (Checked & Halted):** `kgqkvetdhtvlkvktdind` (**PRODUCTION**)  
**Status Summary:** **PASS** (Local Mocked Vitest Signature/Webhook/Expiry Checks) | **BLOCKED** (Live Razorpay Test Mode & Staging DB — Missing `rzp_test_*`/webhook keys & MCP still points to production)  
**Gateway:** Razorpay (Test Mode Required for Phase 5; Live Mode Disabled)  
**Production Safety:** No live Razorpay credentials configured; zero live transactions performed.

---

## 1. Local & Mocked Payment Tests (PASSED)

The following payment, signature, webhook state machine, and subscription-expiry checks passed locally under mocked Vitest runs (`npm test`, `45/45` passing):

### 1.1 Signature & Webhook Idempotency (`tests/razorpay-and-cron.test.ts`)
- `verifies valid Razorpay payment HMAC-SHA256 signature and rejects tampered or non-hex signatures` — **PASSED**
- `verifies valid Razorpay webhook signature and rejects modified raw body` — **PASSED**
- `distinguishes already_processed duplicates, in_progress concurrency, failed retries, and DB claim errors` — **PASSED** (verifies `claimed`, `reclaimed` after failure, `already_processed` -> `{ ok: true, duplicate: true }`, and `in_progress` -> HTTP `409`)
- `transitions active -> expiring -> expired and triggers unpublish after grace period` — **PASSED**

### 1.2 Staging Webhook State Machine & Reconciliation (`tests/staging-remediation.test.ts`)
- `F-04: handles failed webhook recording, retry reclamation, duplicate skipping, and admin reconciliation` — **PASSED** (verifies `processClaimedWebhookEvent` records failure details on `payment_webhook_events` and propagates failure so Razorpay retries instead of marking duplicate success, plus admin `/api/admin/payments/reconcile`)

### 1.3 Article Subscription Billing & Webhook Parity (`tests/articles-expansion.test.ts`)
- `4. blocks uploads when Author Media subscription expires past grace period & runs cron expiry` — **PASSED (Mocked)**
- `5. restricts Editor vs Super Admin author/schedule actions & verifies Razorpay article plan + rate limiting` — **PASSED (Mocked)**

### 1.4 Static SQL Settlement Check (`202612190001` & `202612190002`)
- Verified `claim_razorpay_webhook_event`, `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, and `process_razorpay_payment_refunded` enforce currency (`INR`) & amount parity, row-level locking (`FOR UPDATE`), and handle both profile `payments`/`subscriptions` and `article_payments`/`article_subscriptions` with `service_role`-only execution grants.

---

## 2. Live Razorpay Test Mode & Staging Integration Matrix (`[BLOCKED / UNTESTED]`)

Observed environment state in `.env.local`:
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` = empty (`0` chars)
- `RAZORPAY_KEY_SECRET` = empty (`0` chars)
- `RAZORPAY_WEBHOOK_SECRET` = empty (`0` chars)
- `CRON_SECRET` = empty (`0` chars)
- No staging Supabase database or public staging HTTPS webhook endpoint exists.

| Step 4 Test Scenario | Status | Blocker |
|---|---|---|
| Live Test Mode order creation (`POST /api/payments/create-order` & `POST /api/articles/subscriptions/create-order`) against Razorpay API | **BLOCKED** | Missing `rzp_test_*` `NEXT_PUBLIC_RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` |
| End-to-end Razorpay Test Checkout UI verification & `verify` routes (`/api/payments/verify`, `/api/articles/subscriptions/verify`) | **BLOCKED** | Missing Razorpay Test Mode keys + staging DB |
| Live `payment.captured` signed webhook settlement updating `article_payments` & `article_subscriptions` / `payments` & `subscriptions` | **BLOCKED** | Missing `RAZORPAY_WEBHOOK_SECRET` + staging DB + staging endpoint |
| Live `payment.failed` webhook & retry without downgrading already-paid orders | **BLOCKED** | Missing `RAZORPAY_WEBHOOK_SECRET` + staging DB |
| Live duplicate webhook delivery (HTTP `200 { ok: true, duplicate: true }`) & failed-event retry reclamation | **BLOCKED** | Missing staging DB + live webhook delivery |
| Live `refund.processed` webhook revoking `article_subscriptions` / `subscriptions` cleanly while preserving published article media | **BLOCKED** | Missing Razorpay Test Mode refund + staging DB |
| Live `POST /api/cron/subscriptions` renewal/expiry reminder & grace-period expiry execution | **BLOCKED** | Missing `CRON_SECRET` + staging DB |
