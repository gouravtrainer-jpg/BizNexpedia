# BizNexpedia — Phase 8 API Error Handling & Route Audit Report

**Scope Audited:** `/api/analytics/track`, `/api/articles/*`, `/api/admin/articles/*`, `/api/admin/roles`, `/api/verification`, `/api/webhooks/razorpay`, `/api/cron/subscriptions`, `/api/articles/newsletter`

---

## 1. Confirmed Error-Handling Bugs Fixed

1. **`src/app/api/analytics/track/route.ts` (`FAIL` in Phase 7 -> Fixed in Phase 8):**
   - **Root Cause:** `isSupabaseConfigured()` checked only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, leaving `createAdminClient()` to throw an uncaught `Error: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.` (producing an unhandled HTTP `500`), and `admin.rpc(...)` lacked a `try/catch`.
   - **Fix Applied:**
     - Added explicit `try { admin = createAdminClient(); } catch` returning controlled HTTP **`503`** `{"ok":false,"error":"Analytics service is unavailable."}` (never returning fake `ok: true` and never exposing `SUPABASE_SERVICE_ROLE_KEY` or stack traces).
     - Wrapped `checkRateLimit` and `admin.rpc("record_profile_analytics_event", ...)` in `try/catch` returning controlled HTTP `500` `{"ok":false,"error":"Unable to record analytics event."}` while logging internal errors server-side only.
     - Validated malformed JSON (`400`), Zod schema errors (`400`), rate limits (`429`), and missing profile (`404`).

2. **`src/app/api/webhooks/razorpay/route.ts` (`Task 3` Prevention):**
   - **Root Cause:** Checked `isSupabaseConfigured()` before calling `createAdminClient()` directly. If `RAZORPAY_WEBHOOK_SECRET` were configured while `SUPABASE_SERVICE_ROLE_KEY` was missing, `createAdminClient()` would throw an unhandled `500` instead of returning `503`.
   - **Fix Applied:** Wrapped `createAdminClient()` in `try/catch` returning `503 {"error":"Payment service unavailable."}`.

3. **`src/app/api/cron/subscriptions/route.ts` & `src/app/api/verification/route.ts` (`Task 3` Prevention):**
   - **Root Cause:** Both routes called `createAdminClient()` directly after auth without catching missing service-key errors.
   - **Fix Applied:** Wrapped `createAdminClient()` in `try/catch` returning controlled `503` without leaking credential names.

---

## 2. Route Family Audit Matrix

| Route Group | Env Guard | Input / JSON Validation | Auth & Role Guard | Error Leakage Check | Status |
|---|---|---|---|---|---|
| `POST /api/analytics/track` | Controlled `503` | `400` JSON + Zod | Public telemetry (rate-limited `60/min/IP`) | Safe generic errors (`503`/`500`), `5/5` tests pass | **PASS** |
| `/api/articles/[slug]/view` | Controlled `200 { ok: true }` fallback | `zod` optional `readDurationSeconds` | Public telemetry + bot filter | Safe generic `500` | **PASS** |
| `/api/articles/newsletter` | Controlled `503` when Resend missing | `400` email validation | Rate-limited `5/min/IP` | Safe generic `502`/`503` | **PASS** |
| `/api/articles/upload`, `comments`, `rating`, `report`, `authors/apply` | `503` + `try/catch` SSR fallback | Zod schemas + image magic bytes | `401` unauth, `403` role/entitlement | Raw DB errors redacted (`F-05`) | **PASS** (Guards/Unit) / **BLOCKED** (Authed live HTTP) |
| `/api/admin/articles/**` & `/api/admin/roles` | `503` + `getDb` fallback | UUID + Zod schemas | `401` unauth, `403` role (`F-01`) | Raw DB errors redacted | **PASS** (Guards/Unit) / **BLOCKED** (Authed live HTTP) |
| `/api/verification` | Controlled `503` after auth & path check | Zod + strict prefix/traversal guard | `401` unauth, `403` non-owner (`F-03`) | Safe generic error JSON | **PASS** |
| `/api/webhooks/razorpay` | Controlled `503` if admin client unavailable | `400` invalid HMAC sig / missing event ID | HMAC-SHA256 raw body verification | Logs server-side, returns safe `500`/`409`/`200` | **PASS** (Sig/Unit) / **BLOCKED** (Live Test Mode) |
| `/api/cron/subscriptions` | Controlled `503` if admin client unavailable | Auth header timing-safe check | `401` invalid `CRON_SECRET` | Safe JSON status counts | **PASS** (Auth/Unit) / **BLOCKED** (Live Cron) |
