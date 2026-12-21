# BizNexPedia — Phase 11 Authentication & API Report

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Date:** 2026-12-19  

---

## 1. Account Provisioning Status (Task 3)

| Account Provisioning Method | Outcome | Actual Observed Barrier |
| :--- | :--- | :--- |
| `supabase.auth.admin.createUser({ email_confirm: true })` | **BLOCKED** | `SUPABASE_SERVICE_ROLE_KEY` is missing from `.env.local` (`task-2708`). |
| Public `POST /auth/v1/signup` | **BLOCKED** | Project enforces `mailer_autoconfirm: false`, `anonymous_users: false`, rejects non-MX domains (`400 email_address_invalid`), and hit `429 over_email_send_rate_limit`. |
| Direct SQL test account creation (tested in Phase 9/10 & cleaned up) | **BLOCKED** | Hosted GoTrue rejected password-grant login with `400 {"error_code":"invalid_credentials"}`. |

No existing production users (`auth.users=1`) or administrator roles (`user_roles=1`) were modified.

---

## 2. Article & Editorial HTTP API Matrix (Tasks 4 & 5)

| Scope / Endpoint Group | Classification | Basis |
| :--- | :--- | :--- |
| Unauthenticated route & API protections (`/dashboard`, `/admin`, `/api/profiles`, `/api/admin/*`, `/api/articles/authors/apply`, `/api/articles/upload`, `/api/articles/[slug]/comments`, `/rating`, `/report`) | **PASS** | Verified live HTTP `307`/`401` rejections in Phase 10 (`task-2675`) with identical build code. |
| Public Article reads, search, category filter, 404, view endpoint (`/api/articles`, `/api/categories`, `/api/articles/test-slug/view`) | **PASS** | Verified live HTTP `200`/`404` responses in Phase 10 (`task-2675`). |
| Authenticated Reader, Contributor, Approved Author & Editor API flows (author application -> admin approval -> draft -> edit -> submit -> correction request -> resubmit -> approve -> publish -> comments/ratings/reports -> unpublish) | **BLOCKED** | Stopped after Task 3 account provisioning confirmed missing `SUPABASE_SERVICE_ROLE_KEY` (no confirmed GoTrue JWT sessions obtainable). |
| Mocked multi-role unit coverage (`npm test`) | **PASS (Mocked Unit Suite)** | `50/50` tests passed in `task-2717`; explicitly not counted as live HTTP integration. |
