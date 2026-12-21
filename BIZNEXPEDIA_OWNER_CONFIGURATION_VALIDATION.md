# BizNexPedia — Owner Configuration Validation (Phase 14, Task 2)

**Target Supabase Project:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Inspection Mode:** Safe presence/format/length check (no secret values exposed or overwritten)  
**Date:** 2026-12-19  

---

## 1. Environment Variable Status

| Variable | Visibility | Status in `.env.local` | Format / Project Validation |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | **SET** (`https://kgqkvetdhtvlkvktdind.supabase.co`) | Matches target project ref `kgqkvetdhtvlkvktdind`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | **SET** (`len=208`) | Valid project anon key. |
| `NEXT_PUBLIC_APP_URL` | Public | **SET** (`http://localhost:3000`) | Local origin configured. |
| `EMAIL_FROM` | Config | **SET** (`noreply@biznexpedia.in`) | Sender address configured; awaits `RESEND_API_KEY`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | **MISSING** | Required by `src/lib/supabase/admin.ts`, admin/verification/payment/webhook/cron routes & RPCs. |
| `CRON_SECRET` | Server-only | **MISSING** | Required by `POST /api/cron/subscriptions`. |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public Key ID | **MISSING** | Must be **Test Mode** (`rzp_test_...`). |
| `RAZORPAY_KEY_SECRET` | Server-only | **MISSING** | Paired with Test Mode Key ID. |
| `RAZORPAY_WEBHOOK_SECRET` | Server-only | **MISSING** | Required for Razorpay webhook HMAC SHA-256 verification. |
| `RESEND_API_KEY` | Server-only | **MISSING** | Required for transactional & newsletter email sending. |
| `UPSTASH_REDIS_REST_URL` | Optional Server Config | **MISSING** | Distributed rate limiter falls back to Postgres/memory when absent. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional Server Secret | **MISSING** | Paired with `UPSTASH_REDIS_REST_URL`. |

**VCS & Client Bundle Isolation:**
- `.gitignore:13:.env.local` verified; `.env.local` is untracked.
- Client bundle JS chunks (`.next/static/**/*.js`) verified to contain `0` server secret names (`task-2639`; no codebase changes since Phase 9).

---

## 2. Configuration Checklist for Owner

1. Add `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, Razorpay **Test Mode** credentials (`NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`), `RESEND_API_KEY`, and optionally `UPSTASH_REDIS_REST_*` to `.env.local` per [BIZNEXPEDIA_OWNER_CONFIGURATION_GUIDE.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/BIZNEXPEDIA_OWNER_CONFIGURATION_GUIDE.md).
2. Mirror the exact server credentials inside **Vercel → Project → Settings → Environment Variables** before staging/production deployment (never prefix server secrets with `NEXT_PUBLIC_`).
