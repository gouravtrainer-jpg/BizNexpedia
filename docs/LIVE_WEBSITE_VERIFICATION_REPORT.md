# BizNexpedia Live Website Verification Report

**Date:** 2026-12-28  
**Target URL:** `https://biznexpedia.com`  
**Audit Method:** Direct live HTTP requests + Supabase read-only queries (`kgqkvetdhtvlkvktdind`)  

---

## 1. Live Public Routes Checked

Every public page and sitemap route below was tested directly against `https://biznexpedia.com`:

| Route | HTTP Status | Classification | Notes |
| --- | --- | --- | --- |
| `/` | `200` | **PASS** | Homepage renders (`208,150` bytes) |
| `/explore` | `200` | **PASS** | Discovery page renders |
| `/pricing` | `200` | **PASS** *(pre-deploy UI)* | Loads plans cleanly; pending Hostinger rebuild for updated GST badge |
| `/articles` | `200` | **PASS** | Articles listing renders |
| `/contact` | `200` | **PASS** | Support contact form renders |
| `/about` | `200` | **PASS** | About page renders |
| `/services` | `200` | **PASS** | Services page renders |
| `/privacy` | `200` | **PASS** | Privacy policy renders |
| `/terms` | `200` | **PASS** | Terms & conditions renders |
| `/sitemap.xml` | `200` | **PASS** | Dynamic XML sitemap valid (`3,159` bytes) |
| `/robots.txt` | `200` | **PASS** | Valid crawler policy (`303` bytes) |
| `/auth/login` | `200` | **PASS** | Login UI loads |
| `/auth/register` | `200` | **PASS** | Registration UI loads |
| `/categories/individual` | `200` | **PASS** | IND directory loads |
| `/categories/business` | `200` | **PASS** | BIZ directory loads |
| `/categories/brand` | `200` | **PASS** | BRD directory loads |
| `/categories/organisation` | `200` | **PASS** | ORG directory loads |
| `/categories/institution` | `200` | **PASS** | INS directory loads |
| `/categories/doctor` | `200` | **PASS** | DOC directory loads (`Doctor` separated from `Trainer`/`Teacher`) |
| `/profiles/dr-rajesh-kulkarni-4ad82a` | `200` | **PASS** | Public DOC profile renders; private registration fields (`medical_registration_number`) absent (`doc_leaks_reg_number=False`) |
| `/profiles/shridha-brandlift-technologies-1871ac` | `200` | **PASS** | Public BRD profile renders |
| `/profiles/vaibhav-gadhave-998fcc` | `200` | **PASS** | Public IND profile renders |
| `/articles/next-chapter-of-upi-scaling-digital-payments-globally` | `200` | **PASS** | Public article detail renders |

---

## 2. Live API Security & Health Endpoints Checked

| Endpoint | HTTP Status | Classification | Observed Response |
| --- | --- | --- | --- |
| `GET /api/health` | `200` | **PASS** | `ok: true`, `databaseReachable: true`, `paymentMode: "manual"`, `razorpayConfigured: false`, `webhookConfigured: false` |
| `POST /api/webhooks/razorpay` (unsigned) | `400` | **PASS** | Unsigned webhook rejected |
| `POST /api/admin/payments/reconcile` (unauth) | `401` | **PASS** | Unauthenticated caller blocked |
| `POST /api/payments/create-order` (unauth) | `503` | **PASS** | Blocked cleanly while `PAYMENT_MODE=manual` |
| `POST /api/articles/subscriptions/create-order` (unauth) | `503` | **PASS** | Blocked cleanly while `PAYMENT_MODE=manual` |
| `POST /api/admin/payments/refund` (unauth) | `404` | **BLOCKED (Pre-Deploy)** | Confirms Hostinger has not yet rebuilt latest `main` commit containing new Refund route |

---

## 3. Authenticated Browser & Payment Flows

- **Browser DevTools Status:** **BLOCKED** (`Could not find DevToolsActivePort`; `chrome://inspect/#remote-debugging` not enabled).
- **Live Authenticated Contributor / Admin / Razorpay Test & Live Checkout Flows:** **NOT TESTED** pending Hostinger deploy + Razorpay Test/Live keys + browser debugging or manual QA pass.
