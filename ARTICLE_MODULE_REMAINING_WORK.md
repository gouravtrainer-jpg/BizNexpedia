# BizNexpedia — Article Module Remaining Work & Phase 5–8 Checklist (`ARTICLE_MODULE_REMAINING_WORK.md`)

**Local Status (Phases 1–4):** Code, forward SQL migrations, documentation, and local mocked verification (`45/45` Vitest tests, `typecheck`, `lint`, `next build`) are **complete locally**.  
**Important:** Do **not** consider the module ready for live production launch until the remaining staging & verification gates below are completed.

---

## 1. Staging Integration & Migration Application (Phase 5 — Requires Owner Approval)
1. Provision or select isolated Staging Supabase project (separate from production `kgqkvetdhtvlkvktdind`).
2. Apply migrations in order on Staging only:
   - `202612170001_initial_schema.sql`
   - `202612170002_rls_and_storage.sql`
   - `202612170003_postgres_optimizations.sql`
   - `202612180001_articles_module.sql`
   - `202612190001_staging_security_remediation.sql`
   - `202612190002_articles_expansion.sql`
3. Run `supabase/seed.sql` and verify seeded `article_categories`, `article_monetization_config`, `article_module_config`, and `article-media` Storage bucket.
4. Run Supabase **Security & Performance Advisors** on Staging.

---

## 2. Live Staging End-to-End Test Matrix (Phase 6 — Accounts A–F)
Execute real authenticated browser & API verification on Staging using 6 separate accounts:
- **Account A (Guest):** Read `/articles`, `/articles/[slug]`, `/articles/author/[slug]`; confirm login return intent preserves `#discussion` & focus; confirm `401` on rating/comment/report/apply/upload.
- **Account B (Free User):** Submit rating, review, comment, reply (verify parent reply notification), edit/delete own comment, report article; confirm `403` on creating articles or uploading photos.
- **Account C (Paid Subscriber without Author Approval):** Complete Razorpay **Test Mode** payment for Author Media Plan -> verify `article_payments` + `article_subscriptions` settle via `/api/articles/subscriptions/verify` AND `/api/webhooks/razorpay`; confirm Account C **still cannot** create articles or upload photos (`403`) until editorially approved!
- **Account D (Approved Paid Author):** Submit author application -> approve as Super Admin -> verify `author_approved` notification -> upload cover + inline images via `/api/articles/upload` -> verify `article_media` rows, `500 MB` quota tracking, `10` images/article enforcement, autosave, revision restore, `changes_requested` resubmission, and self-rating denial (`403`).
- **Account E (Editor):** Review/approve/request changes; verify `403` when attempting to publish, schedule, feature, suspend authors, or modify quotas.
- **Account F (Super Admin):** Schedule future publication + run `/api/cron/subscriptions` to verify automatic publish & subscription expiry notice without deleting published images; moderate reviews/comments/reports.

---

## 3. Optional Production Service Integrations
- **Newsletter Email Confirmation:** Currently enabled dynamically only when `RESEND_API_KEY` + `EMAIL_FROM` are configured. Configure verified domain sender in Resend before enabling in production.
- **Optional Upstash Redis:** Built-in PostgreSQL `consume_rate_limit` RPC works out of the box once `202612190001` is applied; configure `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in Vercel if Redis-backed low-latency rate limiting is desired.

---

## 4. Production Promotion (Phase 7–8 — Requires Final Owner Authorization)
1. Confirm fresh backup/snapshot on production `kgqkvetdhtvlkvktdind`.
2. Apply verified forward migrations (`202612180001`, `202612190001`, `202612190002` — skipping any already-applied migrations cleanly via `schema_migrations` check).
3. Deploy application release to Vercel Production with configured `CRON_SECRET`, Razorpay live keys, and webhook endpoint (`https://<domain>/api/webhooks/razorpay`).
