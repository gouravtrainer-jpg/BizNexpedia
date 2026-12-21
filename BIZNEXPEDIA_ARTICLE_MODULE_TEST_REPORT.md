# BizNexpedia — Article Module Test Report (Phase 6)

**Project Ref:** `kgqkvetdhtvlkvktdind` (`https://kgqkvetdhtvlkvktdind.supabase.co`)  
**Status Legend:** `PASS` (verified live), `FAIL` (failed live), `BLOCKED` (missing `.env.local` credentials), `NOT TESTED` (requires interactive browser / email flow).

---

## 1. Public Article Experience

| Feature | Status | Notes & Evidence |
|---|---|---|
| Article listing (`/articles`, `GET /api/articles`) | **PASS** | Returned `200` (`44,662` bytes SSR; `{"items":[],"total":0,"page":1,"pageSize":9}` JSON) against live DB |
| Category filtering (`/articles/category/technology`) | **PASS** | Returned `200` (`29,883` bytes) against `18` live categories |
| Search (`/articles/search?q=India`) | **PASS** | Returned `200` (`34,046` bytes) cleanly |
| Article detail (`get_public_article_by_slug`) | **PASS** | Verified in rolled-back Postgres tx on published test article; `GET /articles/nonexistent-test` returned `404` |
| Featured, Editor's Picks & Popular Authors RPCs | **PASS** | `get_popular_article_authors(6)` & `get_public_articles` executed live cleanly (`0` published articles today) |
| SEO metadata (`sitemap.xml`, `robots.txt`) | **PASS** | `/sitemap.xml` (`200`, `1,158B`), `/robots.txt` (`200`, `204B`) |
| Anonymous reading without login | **PASS** | `/articles*` accessible unauthenticated; private drafts return `0` rows |
| Live View & Analytics tracking (`POST /api/articles/[slug]/view`) | **BLOCKED** | Uses `createAdminClient()` which requires missing `SUPABASE_SERVICE_ROLE_KEY` |

---

## 2. Author Experience

| Feature | Status | Notes & Evidence |
|---|---|---|
| Author application DB & RLS (`author_applications`) | **PASS** | Submit, self-approve block, and cross-user isolation verified in rolled-back Postgres tx |
| Admin author approval & suspension (`article_authors`, `is_approved_article_author`) | **PASS** | Verified status transitions `'approved'` -> `'suspended'` -> `'approved'` |
| Author dashboard SSR guard (`/dashboard/articles`) | **PASS** | Unauthenticated GET returns `307` -> `/auth/login?redirect=%2Fdashboard%2Farticles` |
| Author HTTP submission (`POST /api/articles/authors/apply`) | **PASS / BLOCKED** | Auth check returns `401` when unauthenticated; authenticated E2E HTTP blocked by missing `SUPABASE_SERVICE_ROLE_KEY` |
| Article draft creation & revision unique constraint (`article_revisions`) | **PASS** | Verified live in rolled-back Postgres tx (`search_vector` populated cleanly) |
| Cover & inline media quota reservation (`reserve_article_media_slot`) | **PASS** | Enforces max `10` images/article & `500 MB` quota atomically via advisory lock |
| Live Storage upload/delete (`POST /api/articles/upload`) | **BLOCKED** | Auth guard returns `401`, but signed upload requires missing `SUPABASE_SERVICE_ROLE_KEY` |
| Rich-text autosave UI, preview UI & correction resubmission UI | **NOT TESTED** | Interactive React browser session not run (requires live user session + service key) |

---

## 3. Subscription & Payment Testing

| Feature | Status | Notes & Evidence |
|---|---|---|
| Razorpay Test Checkout order route (`POST /api/articles/subscriptions/create-order`) | **BLOCKED** | Returned HTTP `503 {"error":"Razorpay credentials are not configured yet."}` (Test keys missing in `.env.local`) |
| Live Razorpay Webhook HTTP (`POST /api/webhooks/razorpay`) & Claim RPC | **FAIL** | `claim_razorpay_webhook_event` fails in Postgres with `42883: function pg_catalog.trim(text) does not exist` (fixed in local `202612190003`) + missing `RAZORPAY_WEBHOOK_SECRET` |
| Article payment capture & subscription activation RPC (`process_razorpay_payment_captured`) | **PASS** | Tested live in rolled-back Postgres tx (`scope='article'`, creates `article_subscriptions`, enables `has_article_upload_entitlement()`) |
| Full refund & entitlement revocation (`process_razorpay_payment_refunded`) | **PASS** | Tested live in rolled-back Postgres tx (cancels subscription, sets `has_article_upload_entitlement()=false`, preserves media ledger) |
| Live Cron subscription expiry (`POST /api/cron/subscriptions`) | **BLOCKED** | Missing `CRON_SECRET` & `SUPABASE_SERVICE_ROLE_KEY` (unauthenticated call returned `401`) |

---

## 4. User Engagement & Admin Experience

| Feature | Status | Notes & Evidence |
|---|---|---|
| Login enforcement on comments, ratings, reports | **PASS** | Unauthenticated `POST` calls all returned HTTP `401` |
| Author self-rating / self-review block | **PASS** | Live `trg_prevent_self_article_rating` rejected self-rating with `42501` |
| Comments, threaded replies, ratings, reviews & abuse reports DB triggers | **PASS** | `article_ratings`, `article_reviews`, `article_comments`, `article_reports` & aggregate counters synced cleanly in Postgres tx |
| Cross-user comment edit & impersonation protection | **PASS** | RLS blocked cross-user UPDATE (`0` rows) & spoofed `user_id` INSERT (`42501`) |
| Admin dashboard SSR route (`/admin/articles`) | **PASS** | Unauthenticated request redirected `307` -> `/auth/login?redirect=%2Fadmin%2Farticles` |
| Admin moderation APIs & Analytics (`F-01`–`F-05` + `/api/admin/articles/**`) | **BLOCKED** | Mocked Vitest tests pass (`45/45`), live admin API execution requires `SUPABASE_SERVICE_ROLE_KEY` |

---

## 5. Core Platform Regression

| Existing Workflow | Status | Evidence |
|---|---|---|
| Existing data preservation (`profiles=2`, `user_profiles=1`, `categories=5`, `profile-media=1`) | **PASS** | Verified intact before & after testing |
| Core directory SSR (`/`, `/explore`, `/categories/individual`, `GET /api/categories`) | **PASS** | All returned HTTP `200` with live Supabase data |
| `F-03` verification document cross-user isolation | **PASS** | Live Postgres RLS rejected cross-profile INSERT into `verification_documents` |
| Core profile payment capture RPC (`process_razorpay_payment_captured`) | **PASS** | Verified live (`scope='profile'`, sets `profiles.payment_status='paid'`, `subscription_status='active'`) |
| Profile privileged column trigger (`guard_profile_privileged_columns`) | **FAIL** | Bypassed for `authenticated` callers due to `SECURITY DEFINER` + `CURRENT_USER='postgres'` (fixed in local `202612190003`) |
