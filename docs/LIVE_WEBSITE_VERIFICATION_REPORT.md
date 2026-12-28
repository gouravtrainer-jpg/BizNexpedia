# BizNexpedia Live Website Verification Report

**Date:** 2026-12-28  
**Target URL:** `https://biznexpedia.com`  
**Audit Method:** Live HTTP route & security-header verification + Supabase read-only queries (`kgqkvetdhtvlkvktdind`)  

---

## 1. Live Public Routes & Deployment Markers Verified

| Route / Endpoint | HTTP Status | Classification | Observed Evidence |
| --- | --- | --- | --- |
| `/` | `200` | **PASS** | Homepage renders cleanly; HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and CSP active |
| `/explore`, `/articles`, `/contact`, `/about`, `/services`, `/privacy`, `/terms`, `/sitemap.xml`, `/robots.txt`, `/auth/login`, `/auth/register` | `200` | **PASS** | All public discovery, legal, SEO, and auth pages return `HTTP 200` |
| `/pricing` | `200` | **PASS** | Updated GST (`Tax-inclusive pricing`) & `Pay Manually` badges confirmed live (`03c0c15` deployed) |
| `/categories/individual`, `/business`, `/brand`, `/organisation`, `/institution`, `/doctor` | `200` | **PASS** | All 6 categories render cleanly |
| `/profiles/dr-rajesh-kulkarni-4ad82a`, `/profiles/shridha-brandlift-technologies-1871ac`, `/profiles/vaibhav-gadhave-998fcc` | `200` | **PASS** | Public `DOC`, `BRD`, and `IND` profiles render; Doctor private registration fields not leaked (`doc_leaks_reg_number=False`) |
| `/articles/next-chapter-of-upi-scaling-digital-payments-globally` | `200` | **PASS** | Public article detail renders |
| `/dashboard/billing`, `/admin/payments` (unauth) | `307` | **PASS** | Redirect unauthenticated users to HTTPS login |
| `POST /api/admin/payments/refund` (unauth) | `401` | **PASS** | Confirms new refund API route is deployed live on Hostinger and enforces Admin auth |
| `POST /api/admin/payments/reconcile` (unauth) | `401` | **PASS** | Enforces Admin auth |
| `POST /api/webhooks/razorpay` (unsigned) | `400` | **PASS** | Rejects unsigned requests cleanly |
| `GET /api/health` | `200` | **PASS** | `ok: true`, `databaseReachable: true`, `emailConfigured: true`, `cronConfigured: true`, `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false` |

---

## 2. Authenticated & Real Payment Flows

- **Browser DevTools Status:** **BLOCKED** (`DevToolsActivePort` not found; `chrome://inspect/#remote-debugging` not enabled).
- **Razorpay Test / Live Mode Transactions:** **NOT TESTED** — awaiting Hostinger env vars (`PAYMENT_MODE=both` + Razorpay keys + webhook secret) and Razorpay Dashboard webhook setup.
