# BizNexpedia — Security Test Report (Phase 5)

**Intended Staging Project Ref:** `zwzklaldvakikacqhsrd`  
**Active Connected MCP Ref (Checked & Halted):** `kgqkvetdhtvlkvktdind` (**PRODUCTION**)  
**Status Summary:** **PASS** (Mocked Vitest Security & RBAC Tests) | **BLOCKED** (Live PostgreSQL RLS & Storage Security Tests Across Accounts A–G — MCP still points to `kgqkvetdhtvlkvktdind`)  
**Production Safety:** Zero queries or mutations run against production Supabase (`kgqkvetdhtvlkvktdind`).

---

## 1. Local Mocked Security Tests & Static Findings (`PASSED`)

All `45` unit/route tests across `8` test files passed in `npm test`, covering the following security controls under mocked Supabase & Next.js test harnesses:

### 1.1 Role-Based Access Control (F-01 & Accounts A–F)
- **`tests/staging-remediation.test.ts` — `F-01: blocks editor roles server-side across sensitive admin SSR pages and admin-only APIs` (`PASSED`):**
  - Verifies editor role is denied server-side access on `/admin/audit-logs`, `/admin/payments`, `/admin/verification`, `/admin/roles`, and admin-only APIs (`POST /api/admin/roles`, `POST /api/admin/verification/document-url`, etc.).
- **`tests/articles-expansion.test.ts` (`PASSED`):**
  - **Account A (Guest) & Account C (Paid Subscriber without Author Approval):** blocked from uploading/creating articles (`401` / `403`).
  - **Account D (Approved Paid Author):** restricted to owned drafts, subject to 10 images/article & 500 MB quota, banned from self-rating/self-reviewing, blocked from publishing directly or uploading without active entitlement.
  - **Account E (Editor) vs Account F (Super Admin):** enforces restricted taxonomy/author/scheduling boundaries and admin rate limiting.

### 1.2 Storage Path Validation, Magic Bytes & Verification Document Isolation (F-03)
- **`tests/staging-remediation.test.ts` — `F-03: rejects cross-user verification document registration and path manipulation in /api/verification` (`PASSED`):**
  - Verifies `/api/verification` rejects cross-user `storage_path` prefixes, `..` traversal, and mismatched bucket/path values.
- **`tests/staging-remediation.test.ts` — `F-03: repairs verification_documents INSERT policy forward-only without modifying already-applied migrations` (`PASSED`):**
  - Verifies `202612190001_staging_security_remediation.sql` explicitly binds `vr.profile_id = public.verification_documents.profile_id` without modifying `202612170002`.
- **`tests/articles-expansion.test.ts` — upload magic-byte & quota enforcement (`PASSED`):**
  - Verifies `POST /api/articles/upload` rejects spoofed MIME types / invalid image binary signatures and respects server-side quota denials.
- **`tests/security-remediation.test.ts` (`PASSED`, `13` tests):**
  - Covers atomic `submit_profile` RPC concurrency, `/api/upload` & `PATCH /api/profiles/[id]` TOCTOU closure, anonymous review author redaction, and paid payment preservation.

### 1.3 Distributed Rate Limiting & Error Redaction (F-02, F-05)
- **`tests/staging-remediation.test.ts` — `F-02` & `F-05` (`PASSED`):**
  - Verifies distributed rate-limiter failover/RPC path (`consume_rate_limit`) and confirms raw Postgres constraint/Storage error details are redacted from client JSON responses while logged server-side.

---

## 2. Live Staging Database & Storage Security Tests (`[BLOCKED / UNTESTED]`)

Mocked tests validate Next.js handler logic, Zod validation, and SQL migration syntax structure, **but they do NOT prove PostgreSQL runtime RLS evaluation, `SECURITY DEFINER` privilege boundaries, or Supabase Storage bucket enforcement**.

The following Step 5 tests remain **BLOCKED** pending a separate staging Supabase project:

| Security Verification Target | Live Test Required in Staging | Status |
|---|---|---|
| Real RLS cross-user isolation | Authenticated JWT queries as Account B/C trying `SELECT`/`UPDATE`/`DELETE` on Account D's `profiles`, `verification_documents`, `author_applications`, `article_payments`, `article_subscriptions`, `article_media`, and draft `articles` | **BLOCKED (No staging DB)** |
| Verification RLS (`F-03`) live enforcement | Real PostgREST INSERT into `verification_documents` attempting `profile_id` mismatch (`vr.profile_id != profile_id`) under authenticated session | **BLOCKED (No staging DB)** |
| Privilege & RPC execution lockdown | Attempt direct PostgREST RPC calls as `anon` and `authenticated` against `claim_razorpay_webhook_event`, `process_razorpay_payment_*`, `consume_rate_limit`, `reserve_article_media_slot` (must reject with `42501` permission denied) | **BLOCKED (No staging DB)** |
| Trigger enforcement on drafts & self-reviews | Direct authenticated table `UPDATE` attempting to escalate `article_authors.status` or `articles.status = 'published'`, plus direct `INSERT` into `article_ratings`/`article_reviews` for own article | **BLOCKED (No staging DB)** |
| Storage ownership & entitlement RLS | Real signed-in uploads/overwrites/deletes against `article-media`, `profile-media`, and `verification-documents` buckets testing cross-user paths, expired author subscription, and locked/published profile state | **BLOCKED (No staging DB)** |
| Live rate limiting under Postgres RPC | Concurrent bursts hitting `/api/auth/login`, `/api/articles/upload`, `/api/articles/[slug]/comments`, and payment endpoints backed by real `public.rate_limit_buckets` | **BLOCKED (No staging DB)** |
