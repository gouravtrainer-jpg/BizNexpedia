# BizNexpedia — Phase 7 API Validation Report

**Runtime Server Tested:** Production build (`next start -H 127.0.0.1 -p 3098`) connected to `https://kgqkvetdhtvlkvktdind.supabase.co`  
**Note on Distinction:** Public reads and unauthenticated auth/input guards executed **live via HTTP** (`phase7-api-perf.mjs`); authenticated HTTP mutations requiring user cookies + `SUPABASE_SERVICE_ROLE_KEY` are classified **BLOCKED** (underlying SQL/RPC behavior was separately verified in rolled-back Postgres transactions).

---

## 1. Live HTTP Endpoint Probe Results

| Method & Endpoint | Status | Latency | Observed Response | Classification |
|---|---|---|---|---|
| `GET /api/articles` | `200` | `2634ms` (cold) | `{"items":[],"total":0,"page":1,"pageSize":9}` | **PASS** |
| `GET /api/articles?q=FinTech&category=technology&sort=popular&page=1&pageSize=6` | `200` | `153ms` | `{"items":[],"total":0,"page":1,"pageSize":6}` | **PASS** |
| `GET /api/articles?featured=true` | `200` | `144ms` | `{"items":[],"total":0,"page":1,"pageSize":9}` | **PASS** |
| `GET /api/articles/nonexistent-slug-phase7` | `404` | `157ms` | `{"error":"Article not found"}` | **PASS** |
| `GET /api/categories` | `200` | `626ms` | JSON array of all `5` live categories (`individual`..`institution`) | **PASS** |
| `GET /api/profiles` (unauthenticated) | `401` | `12ms` | `{"error":"Unauthorized"}` | **PASS** |
| `GET /api/admin/articles` (unauthenticated) | `401` | `12ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/articles/authors/apply` (unauth) | `401` | `19ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/articles/upload` (unauth) | `401` | `15ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/articles/test-slug/comments` (unauth) | `401` | `15ms` | `{"error":"Please sign in to post a comment."}` | **PASS** |
| `PATCH /api/articles/test-slug/comments` (unauth) | `401` | `12ms` | `{"error":"Unauthorized"}` | **PASS** |
| `DELETE /api/articles/test-slug/comments?id=...` (unauth) | `401` | `10ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/articles/comments/.../report` (unauth) | `401` | `12ms` | `{"error":"Sign in to report comments."}` | **PASS** |
| `POST /api/articles/test-slug/rating` (unauth) | `401` | `11ms` | `{"error":"Please sign in to rate or review this article."}` | **PASS** |
| `POST /api/articles/test-slug/report` (unauth) | `401` | `11ms` | `{"error":"Please sign in to report an article."}` | **PASS** |
| `POST /api/articles/test-slug/view` (missing service key) | `200` | `10ms` | `{"ok":true}` (graceful no-op guard) | **PASS** |
| `POST /api/analytics/track` (missing service key) | **`500`** | `18ms` | Server threw unhandled `Error: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.` (empty `500` body) | **FAIL** |
| `POST /api/articles/newsletter` (missing `RESEND_API_KEY`) | `503` | `10ms` | `{"error":"Newsletter email delivery is not configured yet."}` | **PASS** |
| `POST /api/admin/articles` & `/[id]/action` (unauth) | `401` | `9–11ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/admin/articles/authors/[id]`, `comments/[id]`, `reviews/[id]`, `reports/[id]`, `taxonomy` (unauth) | `401` | `11ms` | `{"error":"Authentication required."}` | **PASS** |
| `POST /api/admin/verification/document-url` | `405` | `9ms` | Method Not Allowed (`GET`-only route) | **PASS** |
| `POST /api/admin/roles`, `/api/verification`, `/api/upload`, `/api/profiles` (unauth) | `401` | `9–11ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/articles/subscriptions/create-order` & `/api/payments/create-order` | `503` | `9–10ms` | `{"error":"Razorpay credentials are not configured yet."}` | **PASS** (Graceful gate) / **BLOCKED** (Live order) |
| `POST /api/articles/subscriptions/verify` & `/api/payments/verify` (unauth) | `401` | `10ms` | `{"error":"Unauthorized"}` | **PASS** |
| `POST /api/webhooks/razorpay` (unsigned payload / missing secret) | `400` | `10ms` | `{"error":"Invalid webhook signature"}` | **PASS** |
| `POST /api/cron/subscriptions` (unauth) | `401` | `10ms` | `{"error":"Unauthorized cron invocation"}` | **PASS** |

---

## 2. Concurrency & Latency Observation (Task 8)

- **12 Concurrent Public Reads (`6x GET /api/articles` + `6x GET /api/categories`):**
  - Total wall time: `664ms`
  - Average per request: `487ms`
  - Max latency: `661ms`
  - Statuses: `200` (`12/12` succeeded, zero errors/timeouts).
- **Finding (`FAIL` — `/api/analytics/track`):** Unlike `src/app/api/articles/[slug]/view/route.ts` (which checks `!process.env.SUPABASE_SERVICE_ROLE_KEY` and returns `200 { ok: true }` gracefully), `src/app/api/analytics/track/route.ts` checks only `isSupabaseConfigured()` (`URL + ANON_KEY`) and then calls `createAdminClient()`, throwing an unhandled exception (`HTTP 500`) whenever `SUPABASE_SERVICE_ROLE_KEY` is missing.
- **Blocked Scope:** Authenticated HTTP workflows (`POST /api/articles/authors/apply`, `POST /api/admin/articles/**`, `POST /api/articles/upload`, `POST /api/verification`, `POST /api/cron/subscriptions`) remain **BLOCKED** for live HTTP execution until `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` are added to `.env.local`.
