# BizNexPedia — Owner Environment Configuration Guide

**Target Supabase Project:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Payment Environment:** Razorpay **Test Mode ONLY** (`rzp_test_*`) until final live cutover  

> [!IMPORTANT]
> Never paste secret values into chat, commit `.env.local` (`.gitignore:13` excludes it), or prefix server-only secrets with `NEXT_PUBLIC_`.

---

## 1. Current `.env.local` Status (Observed `task-2747`)

- **Already Configured:**
  - `NEXT_PUBLIC_SUPABASE_URL=https://kgqkvetdhtvlkvktdind.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (present, 208 chars)
  - `EMAIL_FROM=noreply@biznexpedia.in`
  - `NEXT_PUBLIC_APP_URL=http://localhost:3000`
- **Still Missing:** `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

---

## 2. Exact Steps to Populate Missing Credentials in `.env.local`

### A. Supabase Service-Role Key (Mandatory)
1. Open Supabase Dashboard → Project **`kgqkvetdhtvlkvktdind`** → **Settings** → **API** (`API Keys`).
2. Copy the **`service_role`** secret key (or server secret key).
3. Add to `.env.local`:
   `SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>`

### B. Cron Secret (Mandatory)
Generate a random 32+ character token locally (PowerShell):
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```
Add to `.env.local`:
`CRON_SECRET=<generated-random-secret>`

### C. Razorpay Test Mode Credentials (Mandatory for Billing Tests)
1. Log into Razorpay Dashboard and switch the top toggle strictly to **Test Mode** (NOT Live Mode).
2. Navigate to **Account & Settings** → **API Keys** → **Generate Test Key**.
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...` (must begin with `rzp_test_`)
   - `RAZORPAY_KEY_SECRET=...`
3. Under **Developers** → **Webhooks** (in Test Mode), create a webhook targeting `/api/webhooks/razorpay` (for production/tunnel URL) and set a webhook secret:
   - `RAZORPAY_WEBHOOK_SECRET=...`
   - Events to enable: `payment.captured`, `payment.failed`, `refund.processed`.

### D. Resend Email Delivery (Recommended / Required for Notification & Newsletter Emails)
1. Open Resend Dashboard → verify domain `biznexpedia.in` matches `EMAIL_FROM=noreply@biznexpedia.in`.
2. Create an API Key with **Sending access**.
3. Add to `.env.local`:
   `RESEND_API_KEY=re_...`

### E. Upstash Redis Rate Limiting (Optional — Recommended for Multi-Instance Vercel)
1. Create a Redis database in Upstash Console.
2. Copy **REST URL** and **REST Token**:
   - `UPSTASH_REDIS_REST_URL=https://...upstash.io`
   - `UPSTASH_REDIS_REST_TOKEN=...`
*(When omitted, BizNexPedia uses PostgreSQL `consume_rate_limit` when `SUPABASE_SERVICE_ROLE_KEY` is present, or in-memory fallback locally.)*

---

## 3. Vercel Production Environment Setup (Later — After Local QA Passes)

In **Vercel Dashboard → Project → Settings → Environment Variables**, configure the same keys for **Production** (using `NEXT_PUBLIC_APP_URL=https://<your-production-domain>`, and keeping Razorpay in **Test Mode** until final sign-off).
