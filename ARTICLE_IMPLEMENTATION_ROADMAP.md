# BizNexpedia — Article & Knowledge Publishing Implementation Roadmap (`ARTICLE_IMPLEMENTATION_ROADMAP.md`)

**Status:** Phases 1–4 Complete Locally · **Paused before Phase 5 (Staging Migration Execution)** awaiting owner approval.

---

## Phase 1 — Repository Audit *(Completed)*
- Audited all existing article docs, SQL migration (`202612180001_articles_module.sql`), APIs, RBAC, upload handlers, public/admin UI, notifications, and Razorpay billing baseline.

## Phase 2 — Implementation & Forward Migration Plan *(Completed)*
- Classified A–E gaps and designed decoupled Author Media monetization (`article_payments`/`article_subscriptions`), `article_media` quota reservation, author application workflows, public enhancements, notifications, and Accounts A–F tests.

## Phase 3 — Local Application Implementation *(Completed)*
- **Public Reader & Discovery:** Created `/articles/author/[slug]`, added `GET /api/articles/[slug]`, Editor's Picks, Popular Authors, env-gated Newsletter (`POST /api/articles/newsletter`), Table of Contents + anchor injection, 1–5★ rating distribution bars, Report Article (`POST /api/articles/[slug]/report`), BreadcrumbList JSON-LD, OG image override, and `?intent=` guest login-return focus.
- **Author & Contributor Workspace:** Created `/dashboard/articles/[id]/edit`, self-serve Author Application form (`POST /api/articles/authors/apply`), Author Media Razorpay checkout/renewal cards, live Storage Quota bar (`500 MB`), `4s` autosave + live status pill, correction note alert, and Revision Restore (`/api/admin/articles/[id]/revisions/restore`).
- **Media Upload & Security:** Added binary magic-byte inspection (`validateImageMagicBytes`), active paid subscription entitlement gate (`getAuthorMediaEntitlement`), atomic `reserve_article_media_slot` RPC call (`<= 10` images/article, `<= 500 MB`), `PATCH`/`DELETE /api/articles/upload`, self-rating prohibition (`403`), and distributed rate limits on admin article APIs.
- **Admin, Notifications & Cron:** Added `/admin/articles/authors` (applications, suspensions, storage usage, article reports), subcategory & monetization settings UI, scheduled publishing (`cron/subscriptions`), and `dispatchNotification()` across article/author/comment/review/subscription events.

## Phase 4 — Forward-Only SQL Migration, Tests & Verification *(Completed Locally)*
- Authored [supabase/migrations/202612190002_articles_expansion.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190002_articles_expansion.sql).
- Added comprehensive test suite [tests/articles-expansion.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/articles-expansion.test.ts) covering Accounts A–F, magic-byte validation, quotas, expiry, self-rating ban, webhooks, and rate limiting.
- Verified `npm run typecheck`, `npm run lint`, `npm test` (`8` files, `45/45` tests), and `npm run build` cleanly.

## Phase 5 — Staging Supabase Integration *(Pending Owner Approval)*
- Apply forward migrations cleanly on an isolated staging Supabase project (`ARTICLE_MODULE_MIGRATION_PLAN.md`).

## Phase 6 — Staging Functional, Security & Payment Tests *(Pending Phase 5)*
- Execute live Accounts A–F browser, RLS, Storage, cron, and Razorpay Test Mode E2E checks (`ARTICLE_MODULE_REMAINING_WORK.md`).

## Phase 7–8 — Production Migration Plan & Deployment *(Pending Staging Gate & Approval)*
- Final production snapshot, migration execution, Vercel rollout, and post-deploy verification.
