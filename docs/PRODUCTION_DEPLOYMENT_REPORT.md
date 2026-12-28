# BizNexpedia Production Deployment Report

**Date:** 2026-12-28  
**Production URL:** https://biznexpedia.com  
**GitHub Repository:** `https://github.com/gouravtrainer-jpg/BizNexpedia.git` (`main`)  
**Supabase Project:** `kgqkvetdhtvlkvktdind` (`ap-south-1`, PostgreSQL `17.12.0.002`)  
**Hosting:** Hostinger Managed Node.js (`Node.js 22 LTS`)  

---

## 1. Deployment Verification Matrix

| Component | Status | Observed Evidence |
| --- | --- | --- |
| Supabase Production DB (`kgqkvetdhtvlkvktdind`) | **PASS** | `17 / 17` local migrations applied on production (`20261228060045` = `202612280002_dual_payment_gateway`). `43` public tables with RLS enabled (`0` disabled); `3` storage buckets (`article-media:true`, `profile-media:true`, `verification-documents:false`) and `10` storage policies active. |
| GitHub Synchronization (`origin/main`) | **PASS** | Verified release commit pushed to `origin/main` (strictly excluding `.env*` and backup dumps; `.gitignore` verified). |
| Next.js Build & Tests | **PASS** | `npm run typecheck` (`0` errors), `npm run lint` (`0` warnings/errors), `npm test` (`31/31` files, `158/158` tests), `npm run build` (`46/46` routes compiled). |
| Hostinger Node.js Deployment | **BLOCKED** | Workspace lacks Hostinger hPanel / SSH / CLI access. Live probe confirms `https://biznexpedia.com` has not rebuilt since push (`/api/admin/payments/refund` returns `404`; `/pricing` omits updated GST badge) and serves `PAYMENT_MODE=manual`, `razorpayConfigured=false`, `webhookConfigured=false`. |
| Razorpay Live / Test Configuration | **BLOCKED** | Requires configuring `PAYMENT_MODE=both`, matching `RAZORPAY_KEY_ID` & `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` directly inside Hostinger Environment Settings + registering `https://biznexpedia.com/api/webhooks/razorpay` in Razorpay Dashboard. |

---

## 2. Controlled Cutover Checklist

1. Pull latest `origin/main` in Hostinger and run `npm install && npm run build && npm run start` (Node.js 22 LTS).
2. Configure Razorpay **Test Mode** credentials first (`PAYMENT_MODE=both`, `rzp_test_*`), restart Node.js, verify `/api/health`, toggle **Both Simultaneous** in `/admin/settings`, and complete a Test-Mode checkout + webhook + refund check.
3. Promote Hostinger env vars to Razorpay **Live Mode** (`rzp_live_*`) and register Live Webhooks at `https://biznexpedia.com/api/webhooks/razorpay`, then perform one authorized low-value verification transaction.
