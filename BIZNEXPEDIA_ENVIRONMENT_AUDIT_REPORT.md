# BizNexpedia — Phase 8 Environment Configuration Audit Report

**Supabase Project Ref:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Security Boundary:** Secret values inspected strictly by existence/character length; zero secrets printed or committed.

---

## 1. Environment Variable Inventory (Mandatory vs. Optional)

| Variable | Classification | Scope | `.env.local` Status | Dependent Routes / Modules |
|---|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | **Mandatory** | Client & Server | Present (`http://localhost:3000`) | Metadata, `sitemap.ts`, `robots.ts`, auth callback URLs |
| `NEXT_PUBLIC_APP_NAME` | **Mandatory** | Client & Server | Present (`11` chars) | Brand identity / layout |
| `NEXT_PUBLIC_SUPABASE_URL` | **Mandatory** | Client & Server | Present (`https://kgqkvetdhtvlkvktdind.supabase.co`) | Supabase client, SSR, admin client, middleware |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Mandatory** | Client & Server | Present (`208` chars) | Supabase browser/SSR clients & middleware |
| `SUPABASE_SERVICE_ROLE_KEY` | **Mandatory** | **Server-Only** | **MISSING (`0` chars)** | `/api/analytics/track`, `/api/articles/upload`, `/api/articles/[slug]/view`, `/api/admin/**`, `/api/verification`, `/api/webhooks/razorpay`, `/api/cron/subscriptions`, `consume_rate_limit` |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | **Mandatory for Payments** | Client & Server | **MISSING (`0` chars)** | `/api/payments/create-order`, `/api/articles/subscriptions/create-order` |
| `RAZORPAY_KEY_SECRET` | **Mandatory for Payments** | **Server-Only** | **MISSING (`0` chars)** | Razorpay order creation & HMAC payment signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | **Mandatory for Payments** | **Server-Only** | **MISSING (`0` chars)** | `/api/webhooks/razorpay` HMAC webhook signature verification |
| `CRON_SECRET` | **Mandatory for Production Cron** | **Server-Only** | **MISSING (`0` chars)** | `/api/cron/subscriptions` bearer authorization |
| `RESEND_API_KEY` | **Optional** | **Server-Only** | **MISSING (`0` chars)** | `/api/articles/newsletter`, email notifications |
| `EMAIL_FROM` | **Optional** | **Server-Only** | Present (`22` chars) | Sender address when `RESEND_API_KEY` is configured |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | **Optional** | **Server-Only** | Unset | Distributed Redis override; falls back to Postgres `consume_rate_limit` |

---

## 2. Client Exposure & Configuration Safety Checks

- **Client Bundle Isolation (`PASS`):** Recursive grep across `src/components/**` and `src/app/**/*.tsx` confirmed zero references to `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `CRON_SECRET`. `src/lib/supabase/admin.ts` guards `typeof window !== "undefined"`.
- **`.env.example` Updated (`PASS`):** Documented mandatory vs. optional variables, Razorpay Test Mode placeholder guidance (`rzp_test_your_key_id`), server-only warnings, and fallback behavior cleanly with placeholders only.
- **Exact Configuration Required to Unblock Live HTTP Tests (in `.env.local` & Vercel Env Settings):**
  1. Copy project `service_role` secret key from Supabase Dashboard -> `kgqkvetdhtvlkvktdind` -> `Project Settings -> API Keys` into `SUPABASE_SERVICE_ROLE_KEY`.
  2. Set a random `>= 16`-character `CRON_SECRET` (32+ chars recommended).
  3. Set Razorpay **Test Mode** credentials (`NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
