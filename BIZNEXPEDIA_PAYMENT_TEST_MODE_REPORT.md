# BizNexPedia — Phase 9 Payment, Subscription & Cron Test Report

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Mode:** Razorpay Live Mode strictly disabled; Test Mode unconfigured  
**Date:** 2026-12-19  

---

## 1. Environment Precondition Status

All Razorpay, Cron, and Email server secrets are currently **MISSING** from `.env.local`:
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` — MISSING
- `RAZORPAY_KEY_SECRET` — MISSING
- `RAZORPAY_WEBHOOK_SECRET` — MISSING
- `CRON_SECRET` — MISSING
- `RESEND_API_KEY` — MISSING
- `SUPABASE_SERVICE_ROLE_KEY` — MISSING (also required for webhook settlement, order persistence, and cron execution)

---

## 2. Live Guard & Endpoint Behavior Verified (`task-2637`)

| Check | Outcome | Observed HTTP Response |
| :--- | :--- | :--- |
| `POST /api/payments/create-order` (without Razorpay keys) | **PASS (Fail-Closed Guard)** | `503` `{"error":"Razorpay credentials are not configured yet."}` (9 ms). |
| `POST /api/articles/subscriptions/create-order` (without Razorpay keys) | **PASS (Fail-Closed Guard)** | `503` `{"error":"Razorpay credentials are not configured yet."}` (9 ms). |
| `POST /api/payments/verify` (unauthenticated) | **PASS** | `401` `{"error":"Unauthorized"}` (9 ms). |
| `POST /api/articles/subscriptions/verify` (unauthenticated) | **PASS** | `401` `{"error":"Unauthorized"}` (9 ms). |
| `POST /api/webhooks/razorpay` (invalid signature) | **PASS (Fail-Closed Guard)** | `400` `{"error":"Invalid webhook signature"}` (10 ms). |
| `POST /api/cron/subscriptions` (no header / wrong Bearer token) | **PASS** | `401` `{"error":"Unauthorized cron invocation"}` (`task-2534`, `task-2637`). |
| `POST /api/articles/newsletter` (without `RESEND_API_KEY`) | **PASS (Fail-Closed Guard)** | `503` `{"error":"Newsletter email delivery is not configured yet."}` (9 ms). |

---

## 3. Razorpay Test Mode, Cron & Email Lifecycle Tests (Tasks 6, 7, 8)

All live Razorpay Test Mode, authorized Cron, and Resend email transactions are **BLOCKED** until genuine Test Mode / server credentials are provided:

| Integration Scope | Status | Blocker |
| :--- | :--- | :--- |
| Razorpay Test Mode order creation (profile & author subscriptions) | **BLOCKED** | Missing `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`. |
| Successful payment checkout & HMAC signature verification | **BLOCKED** | Missing Razorpay Test Mode keys + authenticated test session. |
| Failed payment & invalid signature rejection against real Test Mode payload | **BLOCKED** | Missing `RAZORPAY_KEY_SECRET`. |
| Webhook processing, duplicate idempotency (`23505`), failed-event retry reclamation, & refund entitlement revocation | **BLOCKED** | Missing `RAZORPAY_WEBHOOK_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`. |
| Author Media Subscription activation, grace expiry (`7 days`), & renewal | **BLOCKED** | Missing Razorpay Test Mode keys + `SUPABASE_SERVICE_ROLE_KEY`. |
| Authorized `POST /api/cron/subscriptions` expiry sweep & idempotent rerun | **BLOCKED** | Missing `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`. |
| Resend emails (author application, approval, rejection, article submit/changes/publish, newsletter) | **BLOCKED** | Missing `RESEND_API_KEY`, `EMAIL_FROM`, and `SUPABASE_SERVICE_ROLE_KEY`. |

*Note:* Mocked unit tests (`tests/razorpay-and-cron.test.ts` and `tests/staging-remediation.test.ts`) pass locally inside `npm test` (`50/50`), but are explicitly excluded from live payment verification per Phase 9 acceptance rules.
