# BizNexPedia — Phase 9 Authentication & Server Integration Test Report

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Date:** 2026-12-19  

---

## 1. Inspected Components (Task 2)

- `src/lib/supabase/admin.ts`: Enforces `typeof window === "undefined"` and validates `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- `src/lib/supabase/server.ts`: Uses `@supabase/ssr` `createServerClient` bound to Next.js request cookies (`getAll` / `setAll`).
- `src/lib/supabase/client.ts`: Uses `@supabase/ssr` `createBrowserClient` with public URL + anon key only.
- `src/middleware.ts`: Calls `supabase.auth.getUser()` before allowing `/dashboard*` or `/admin*`, redirects unauthenticated users to `/auth/login?redirect=...`, queries `user_roles` to block non-staff from `/admin*` (`/dashboard?error=unauthorized`), and attaches `Cache-Control: no-store, max-age=0` on protected routes.
- `src/lib/auth/rbac.ts`: Server-side `getCurrentUserContext()`, `requireAdminUser()`, `requireSuperAdminUser()`, `requireAdminApi()`, and `requireStaffApi()` verify JWT user identity with Supabase Auth and `user_roles` per request.

---

## 2. Live Authentication Test Matrix

| Test Case | Outcome | Observed HTTP / Runtime Evidence |
| :--- | :--- | :--- |
| Unauthenticated `GET /dashboard` | **PASS** | `307` redirect to `http://localhost:3097/auth/login?redirect=%2Fdashboard` (`task-2534`). |
| Unauthenticated `GET /admin` | **PASS** | `307` redirect to `http://localhost:3097/auth/login?redirect=%2Fadmin` (`task-2534`). |
| Unauthenticated `GET /dashboard/articles` (Browser CDP) | **PASS** | Redirected to `/auth/login?redirect=%2Fdashboard%2Farticles` (`task-2637`). |
| Unauthenticated `GET /admin/articles` (Browser CDP) | **PASS** | Redirected to `/auth/login?redirect=%2Fadmin%2Farticles` (`task-2637`). |
| Anonymous API access (`/api/profiles`, `/api/admin/articles`, `/api/articles/authors/apply`, `/api/articles/upload`, `/api/admin/roles`, `/api/verification`, `/api/admin/articles/[id]/action`, `/api/admin/articles/authors/[id]`, `/api/admin/articles/reports/[id]`, `/api/payments/verify`, `/api/articles/subscriptions/verify`) | **PASS** | All returned `401` (`task-2534`, `task-2637`). |
| Tampered/expired auth cookie (`sb-kgqkvetdhtvlkvktdind-auth-token=expired.invalid.jwt`) on `/api/admin/articles` & `/dashboard` | **PASS** | API returned `401`; page returned `307` redirect to `/auth/login` (`task-2534`). |
| Wrong password (`POST /api/auth/login`) | **PASS** | Returned `401` `{"error":"Invalid email or password, or email not verified yet."}` (`task-2534`). |
| Public Auth configuration (`GET /auth/v1/settings`) | **PASS** | Confirmed `"email":true`, `"disable_signup":false`, `"mailer_autoconfirm":false`, `"anonymous_users":false`. |
| Client JS bundle secret scan (`.next/static/**/*.js`) | **PASS** | `0` references to `SUPABASE_SERVICE_ROLE_KEY` or server secrets (`task-2639`). |
| Authenticated login (`POST /api/auth/login`) + Multi-role HTTP RBAC (`contributor`, `author`, `editor`, `admin`) | **BLOCKED** | Hosted GoTrue requires confirmed accounts created via GoTrue (`/auth/v1/signup` hit `429 over_email_send_rate_limit` / `400 email_address_invalid` with `mailer_autoconfirm:false`) or `auth.admin.createUser({ email_confirm: true })` (blocked because `SUPABASE_SERVICE_ROLE_KEY` is missing in `.env.local`). Direct SQL-inserted `auth.users` test accounts returned `400 invalid_credentials` on `/auth/v1/token?grant_type=password` despite valid bcrypt hashes. |
| Live `SUPABASE_SERVICE_ROLE_KEY` unauthorized vs authorized server access | **BLOCKED (Fail-closed PASS)** | With key missing, `createAdminClient()` throws server-side only and affected routes return controlled `503` without leaking env var names (`task-2637`). Live authorized `service_role` runtime verification awaits key provisioning. |
