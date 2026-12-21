# BizNexpedia — Security Validation Report (Phase 6)

**Target Supabase Project:** `kgqkvetdhtvlkvktdind`  
**Security Verdict:** **FAILED LIVE GATE — CRITICAL TRIGGER BYPASS & RPC RUNTIME BUGS REQUIRE `202612190003` BEFORE PRODUCTION**

---

## 1. Security Findings Summary (Live PostgreSQL Verification)

| ID | Control / Vulnerability Tested | Live Result | Details & Remediation |
|---|---|---|---|
| **SEC-L1** | `guard_article_privileged_columns()` prevents `authenticated` author from setting `editorial_status = 'approved'` or `is_editors_pick = TRUE` | **FAIL (CRITICAL)** | Function had `SECURITY DEFINER` + `CURRENT_USER IN ('postgres', ...)`, causing `CURRENT_USER` to always equal `'postgres'`. Fixed in local [202612190003_runtime_security_hotfix.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190003_runtime_security_hotfix.sql) via `SECURITY INVOKER` + tighter `articles` UPDATE RLS `WITH CHECK`. |
| **SEC-L2** | `guard_profile_privileged_columns()` prevents contributor from directly modifying `profiles.editorial_status` | **FAIL (CRITICAL)** | Same `SECURITY DEFINER` + `CURRENT_USER` defect on `public.profiles`. Fixed to `SECURITY INVOKER` in `202612190003_runtime_security_hotfix.sql`. |
| **SEC-L3** | Distributed rate limiter (`consume_rate_limit`) & webhook claim (`claim_razorpay_webhook_event`) runtime execution | **FAIL (HIGH)** | Both fail in Postgres 17 with `ERROR: 42883: function pg_catalog.trim(text) does not exist`. Replaced with `pg_catalog.btrim(...)` in `202612190003_runtime_security_hotfix.sql`. |
| **SEC-L4** | Private draft isolation (`anon` & other authenticated readers) | **PASS** | Unapproved drafts invisible (`0` rows via direct table `SELECT` and `get_public_articles`) |
| **SEC-L5** | Author application cross-user isolation & self-approval block | **PASS** | Other users see `0` rows; author cannot update `status` to `'approved'` |
| **SEC-L6** | `F-03` Verification document cross-user & cross-profile RLS check | **PASS** | Live INSERT into `verification_documents` for another user's profile rejected cleanly |
| **SEC-L7** | Service-role RPC isolation (`process_razorpay_payment_captured`, `reserve_article_media_slot`, etc.) | **PASS** | Live Postgres `proacl = postgres=X/postgres,service_role=X/postgres`; `authenticated` invocation rejected |
| **SEC-L8** | Self-rating prevention, comment impersonation & cross-user comment modification | **PASS** | `42501` raised on self-rating & spoofed `user_id`; `0` rows modified on cross-user comment UPDATE |
| **SEC-L9** | Upload entitlement gating (`has_article_upload_entitlement()`) | **PASS** | Returns `false` unpaid, `true` active paid, `false` after full refund, `false` when suspended |
| **SEC-L10** | Storage ownership & HTTPS binary upload (`profile-media`, `verification-documents`, `article-media`) | **BLOCKED** | Unauthenticated `/api/articles/upload` returns `401`, live signed HTTPS Storage testing blocked by missing `SUPABASE_SERVICE_ROLE_KEY` |
| **SEC-L11** | HTML sanitization (`sanitizeRichHtml`) & editor/super-admin HTTP separation (`F-01`) | **PASS (Mocked/Unit)** / **BLOCKED (Live HTTP)** | Verified in Vitest (`npm test`, `45/45`); live admin HTTP routes blocked by missing `SUPABASE_SERVICE_ROLE_KEY` |
