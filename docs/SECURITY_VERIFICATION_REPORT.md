# BizNexpedia — Security Verification Report

- **Date:** 2026-12-27 02:09 IST
- **Production Website:** `https://biznexpedia.com` (Live commit `c124bcd`)
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)

---

## 1. Database & Storage Security Verification (`kgqkvetdhtvlkvktdind`)

| Security Control | Status | Live Verification Evidence |
|---|---|---|
| Row Level Security (`public` schema) | **PASS** | `43/43` `public` tables have `relrowsecurity = true` (`pg_class` query) |
| `public.rls_auto_enable()` privilege hardening | **PASS** | `anon_rls_auto = false`, `auth_rls_auto = false` (`has_function_privilege` check) |
| Doctor private medical registration fields (`is_public = false`) | **PASS** | `medical_registration_number`, `medical_registration_council`, `declaration_accepted` all have `is_public = false` & `is_searchable = false` in `public.category_fields`; Admin-only review in UI/API |
| Multi-permissive policy cleanup & FK indexes (`202612250002`) | **PASS** | `0` duplicate permissive `SELECT` warnings (`get_advisors` `performance`); `24` FK covering indexes applied cleanly |
| `get_public_profiles()` (`202612270001` / `20261226203207`) | **PASS** | Uses `SECURITY DEFINER SET search_path = ''`, filters `p.publication_status = 'published' AND p.deleted_at IS NULL`, restricts dynamic JSON/text matching to `cf.is_public = TRUE`; `GRANT EXECUTE` active for `anon`, `authenticated`, `service_role` |
| Storage buckets & RLS policies (`storage.buckets`, `storage.objects`) | **PASS** | `verification-documents` (`public: false`, 10 MB) restricted by `Owners and admins read verification-documents`; `profile-media` & `article-media` (`public: true`, 5 MB) enforce owner/author upload/update/delete policies (`10` policies verified live) |
| Supabase Auth Leaked Password Protection | **BLOCKED** | `get_advisors` (`type: "security"`) reports `auth_leaked_password_protection` `WARN` (disabled in Supabase Auth Dashboard; requires manual toggle in Authentication → Password Settings) |

---

## 2. Application & Production Endpoint Security (`https://biznexpedia.com`)

| Security Control | Status | Live / Code Evidence |
|---|---|---|
| Account-type self-escalation prevention (`BUG-01`) | **PASS** | Verified in `tests/stabilization-regression.test.ts`; `PATCH /api/account` rejects non-admin `account_type` mutations (`403`) |
| Safe origin & OAuth redirect validation (`BUG-02`) | **PASS** | `resolveSafeAppOrigin(request)` prevents `0.0.0.0` / untrusted proxy host redirects (`tests/stabilization-regression.test.ts`, `tests/production-readiness.test.ts`) |
| Unauthenticated route & API guards | **PASS** | Live HTTP probes: `GET /dashboard` (`307`), `/admin` (`307`), `/dashboard/profiles/new` (`307`) redirect to `/auth/login`; `GET /api/profiles` (`401`); `GET /api/cron/subscriptions` (`401`) |
| Input, URL & XSS/script-scheme protection | **PASS** | `individual.ts` & `doctor.ts` reject unsafe `javascript:`/`data:` URLs and enforce experience year bounds & tag deduplication (`tests/individual-profile.test.ts`, `tests/doctor-profile.test.ts`) |
| Transport & HTTP security headers | **PASS** | Live `curl.exe -sI`: `http://biznexpedia.com/` `301`, `https://www.biznexpedia.com/` `308`, `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` active |
| Secret & `.env` hygiene | **PASS** | `.gitignore` ignores `.env*`; `0` secrets found in Git history or case-sensitive code/docs scan |
