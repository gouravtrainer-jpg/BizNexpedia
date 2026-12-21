# BizNexPedia — Phase 15 Owner Configuration Guide

**Supabase Project:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Target File (Local QA):** `.env.local` (already git-ignored via `.gitignore:13`)  
**Payment Environment:** Razorpay **Test Mode ONLY** (`rzp_test_*`)

---

## 1. Current `.env.local` Verification

- **Present (`SET`):**
  - `NEXT_PUBLIC_SUPABASE_URL=https://kgqkvetdhtvlkvktdind.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`len=208`)
  - `EMAIL_FROM=noreply@biznexpedia.in`
  - `NEXT_PUBLIC_APP_URL=http://localhost:3000`
- **Missing (`MISSING`):** `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

---

## 2. Step-by-Step Owner Action Map

### Step 1 — `SUPABASE_SERVICE_ROLE_KEY` (Mandatory)
- **Exact Action:** Copy the server `service_role` secret key and append `SUPABASE_SERVICE_ROLE_KEY=<value>` to `.env.local`.
- **Exact Dashboard Location:** Supabase Dashboard → Project **`kgqkvetdhtvlkvktdind`** → **Project Settings** → **API** (`Project API keys` / `Secret keys`).
- **Required Configuration:** Server-only key (never prefix with `NEXT_PUBLIC_`). Keep `.env.local` untracked.
- **Expected Verification Result:** `createAdminClient()` initializes cleanly; `POST /api/analytics/track` stops returning `503` for missing client; `supabase.auth.admin.createUser()` works.
- **What Can Proceed Afterward:** Temporary test account provisioning (Task 4), Authenticated APIs (Task 5), Editorial Lifecycle (Task 6), Storage quota RPC (Task 7), Authenticated Chrome E2E (Task 10).

### Step 2 — `CRON_SECRET` (Mandatory)
- **Exact Action:** Generate a random 32+ character token locally and add `CRON_SECRET=<value>` to `.env.local`.
  ```powershell
  [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
  ```
- **Exact Location:** Local workspace `.env.local` (and later Vercel Dashboard → **Project Settings → Environment Variables**).
- **Required Configuration:** String >= 16 characters (32+ bytes Base64/hex recommended).
- **Expected Verification Result:** `POST /api/cron/subscriptions` with `Authorization: Bearer <CRON_SECRET>` returns `200` (while missing/wrong headers return `401`).
- **What Can Proceed Afterward:** Task 9 authorized Cron subscription expiration and idempotency testing.

### Step 3 — Razorpay Test Mode (`NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)
- **Exact Action:** Switch Razorpay Dashboard to **Test Mode**, generate a Test API Key pair, and create a Test Webhook pointing to `<app-url>/api/webhooks/razorpay`.
- **Exact Dashboard Location:**
  - Keys: Razorpay Dashboard (Test Mode toggle ON) → **Account & Settings** → **API Keys** → **Generate Test Key**.
  - Webhook: Razorpay Dashboard (Test Mode) → **Developers** → **Webhooks** → **+ Add New Webhook**.
- **Required Configuration in `.env.local`:**
  - `NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...` (must start with `rzp_test_`)
  - `RAZORPAY_KEY_SECRET=<test-secret>`
  - `RAZORPAY_WEBHOOK_SECRET=<test-webhook-secret>` (subscribe to `payment.captured`, `payment.failed`, `refund.processed`)
- **Expected Verification Result:** `/api/payments/create-order` and `/api/articles/subscriptions/create-order` return `200` with `orderId` + `rzp_test_*`; signed webhooks return `200` and settle DB rows cleanly.
- **What Can Proceed Afterward:** Complete Task 8 Razorpay Test Mode order, capture, failed-payment, webhook idempotency, refund, renewal, and author entitlement tests.

### Step 4 — Resend Email Delivery (`RESEND_API_KEY`)
- **Exact Action:** Generate an API key in Resend for verified domain `biznexpedia.in` and add `RESEND_API_KEY=<re_...>` to `.env.local`.
- **Exact Dashboard Location:** Resend Dashboard → **Domains** (verify `biznexpedia.in` matches `EMAIL_FROM=noreply@biznexpedia.in`) → **API Keys** → **Create API Key** (`Sending access`).
- **Required Configuration:** `RESEND_API_KEY=re_...` paired with existing `EMAIL_FROM=noreply@biznexpedia.in`.
- **Expected Verification Result:** Author/editorial notifications record `email_status = 'sent'` and `/api/articles/newsletter` returns `200` instead of `503`.
- **What Can Proceed Afterward:** Task 9 Resend notification and newsletter validation using an owner-controlled test recipient.

### Step 5 — Upstash Redis Rate Limiting *(Optional — Recommended for Multi-Instance Vercel)*
- **Exact Action:** Create a Redis database and copy REST credentials to `.env.local`.
- **Exact Dashboard Location:** Upstash Console → **Redis** → **Create Database** → **REST API** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`).
- **Required Configuration:** HTTPS REST URL + Bearer token.
- **Expected Verification Result:** `checkRateLimit()` in `src/lib/security/rate-limit.ts` uses Upstash Redis REST instead of falling back to Postgres/memory.
- **What Can Proceed Afterward:** Multi-instance distributed HTTP `429` verification (Task 11).

### Step 6 — Vercel Environment Variables *(Only When Owner Authorizes Staging/Production Deployment)*
- **Exact Location:** Vercel Dashboard → Project → **Settings** → **Environment Variables**.
- **Required Configuration:** Add identical server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, Razorpay Test Mode keys initially, `RESEND_API_KEY`, `EMAIL_FROM`, `UPSTASH_REDIS_REST_*`, and `NEXT_PUBLIC_APP_URL=https://<domain>`).
