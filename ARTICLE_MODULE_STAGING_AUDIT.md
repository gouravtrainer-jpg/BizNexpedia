# BizNexpedia — Article & Knowledge Publishing Module Audit (`ARTICLE_MODULE_STAGING_AUDIT.md`)

**Updated Date:** 2026-12-19 *(Post Phase 3 Local Implementation & Phase 4 Forward Migration Preparation)*  
**Environment Boundary:** All source, SQL, and Vitest changes executed locally only. Live Supabase (`staging` and `production kgqkvetdhtvlkvktdind`) remains unmodified.

---

## 1. Feature Classification Matrix (A–E)

**Legend:** **A** = Implemented & tested locally (mocked/static) · **B** = Implemented locally, needs live staging runtime verification · **C** = Partially implemented · **D** = Missing · **E** = Insecure/Broken

| Domain | Feature / Requirement | Pre-Phase 3 Status | Current Local Status | Evidence / Notes |
| :--- | :--- | :---: | :---: | :--- |
| **Database & Schema** | Base 12 isolated article tables, FTS & rating/comment triggers (`202612180001`) | A | **A** | Preserved intact without modification. |
| **Database & Schema** | Subcategories (`parent_id`), OG image, scheduling, Editor's Picks, author apps, paid author plans (`article_payments`/`article_subscriptions`), `article_media`, `article_reports`, self-rating trigger | D | **B** | Defined cleanly in forward migration [202612190002_articles_expansion.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612190002_articles_expansion.sql); awaiting live staging SQL execution. |
| **Public Website** | `/articles`, `/articles/[slug]`, `/articles/category/[slug]`, `/articles/search`, `/articles/author/[slug]`, `GET /api/articles/[slug]`, ToC, Editor's Picks, Popular Authors, Rating Distribution, Report Article, Newsletter (env-gated) | C / D | **A / B** | Implemented across `src/app/(public)/articles/**` & `src/components/articles/**`; newsletter activates strictly when `RESEND_API_KEY` + `EMAIL_FROM` are set. |
| **Authoring & Workflow** | Contributor draft edit/resubmit (`/dashboard/articles/[id]/edit`), Author Application (`/api/articles/authors/apply`), autosave + save indicator, revision restore (`/api/admin/articles/[id]/revisions/restore`), correction notes | D / E | **A / B** | Fixed broken draft reopening & added full author portal + autosave + revision restore; verified in `tests/articles-expansion.test.ts`. |
| **Media & Quotas** | Magic-byte validation (`JPEG`/`PNG`/`WebP`), `<= 10` images/article, `<= 5 MB`/img, `<= 500 MB` quota, concurrent reservation RPC (`pg_advisory_xact_lock`), captions/alt/sort/delete | D / E | **A / B** | `validateImageMagicBytes` + `reserve_article_media_slot` RPC + `/api/articles/upload` (`POST`/`PATCH`/`DELETE`) verified locally; needs live Storage/PG contention test in staging. |
| **Monetization** | Decoupled Razorpay Author Media subscription (`/api/articles/subscriptions/*`), webhook dual-scope settlement, cron expiry/grace period preserving published images | D | **A / B** | Tested via mocked Razorpay verification, duplicate webhook handling, and cron expiry; requires live Razorpay Test Mode E2E in staging. |
| **Security & Engagement** | Guest intent return (`?intent=`), self-rating ban (`403` + trigger), admin API rate limiting (`429`), editorial RBAC (`editor` vs `admin`/`super_admin`), workflows notifications (`dispatchNotification`) | C / D / E | **A** | Verified across `tests/articles-module.test.ts`, `tests/articles-expansion.test.ts`, and `tests/staging-remediation.test.ts`. |

---

## 2. Unresolved Live Verification Dependencies
- **Live PostgreSQL / RLS Execution:** Live SQL triggers, indexes, `article_media` quota locks, and Storage `article-media` policies have not run against PostgreSQL yet until staging migration approval is granted.
- **Browser / Razorpay Test Mode Checkout:** Live popup checkout & webhook round-trip require Staging Vercel + Staging Supabase + Razorpay Test keys.
