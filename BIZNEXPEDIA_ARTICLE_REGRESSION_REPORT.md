# BizNexpedia — Phase 8 Article Module & Data Regression Report

**Supabase Project Ref:** `kgqkvetdhtvlkvktdind`  
**Database Verification Scope:** Verified `kgqkvetdhtvlkvktdind` connection (`get_project_url`), preserved record counts, mocked Vitest suite (`50/50`), and live Phase 7/6 Postgres transaction baseline (`auth.users=1`, `profiles=2`, `articles=0`, `article_categories=18`, `article_tags=8`).

---

## 1. Article Module Feature Status Matrix

| Workflow / Feature | Unit / DB Logic | Live HTTP / Browser State | Final Status | Notes |
|---|---|---|---|---|
| 1. Public article listing (`/articles`, `/api/articles`) | **PASS** | **PASS** | **PASS** | Verified against `kgqkvetdhtvlkvktdind` (`200`) |
| 2. Article details (`/articles/[slug]`, `get_public_article_by_slug`) | **PASS** | **PASS** (404 fallback) / **PASS** (DB RPC) | **PASS** | Verified published slug returns full article without `editor_notes`; nonexistent returns `404` |
| 3. Article search (`/articles/search`, `?q=...`) | **PASS** | **PASS** | **PASS** | Verified SSR & JSON query against `get_public_articles` |
| 4. Category filtering (`/articles/category/[slug]`, `?category=...`) | **PASS** | **PASS** | **PASS** | Verified against `18` seeded categories |
| 5. Author profiles (`/articles/author/[slug]`, `get_public_author_profile`) | **PASS** | **BLOCKED** (needs seeded published author) | **PASS (DB/Unit)** / **NOT TESTED (UI)** | Verified SQL RPC & unit suite cleanly |
| 6. Draft creation (`articles` INSERT) | **PASS** | **BLOCKED** (missing service key + authed UI) | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Tested in rolled-back Postgres tx & Vitest |
| 7. Draft editing & autosave | **PASS** | **NOT TESTED** (browser) | **PASS (DB/Unit)** / **NOT TESTED (UI)** | `guard_article_privileged_columns` permits draft fields while blocking escalations |
| 8. Article submission (`editorial_status='submitted'`) | **PASS** | **BLOCKED** | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Verified author submission & lock during `under_review` |
| 9. Editorial approval (`under_review` -> `changes_requested` -> `approved`) | **PASS** | **BLOCKED** | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Editor permissions verified in Postgres |
| 10. Publication (`publication_status='published'`) | **PASS** | **BLOCKED** | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Admin/Super-Admin only; enforced by `chk_article_published_requires_approved` + trigger + RLS |
| 11. Unpublication (`publication_status='unpublished'`) | **PASS** | **BLOCKED** | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Verified published article immediately disappears from public discovery RPCs |
| 12. Comments & replies (`article_comments`) | **PASS** | **PASS** (`401` unauth) / **BLOCKED** (authed HTTP) | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Threaded replies, cross-user protection & aggregate triggers pass in Postgres tx |
| 13. Ratings & reviews (`article_ratings`, `article_reviews`) | **PASS** | **PASS** (`401` unauth) / **BLOCKED** (authed HTTP) | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Self-rating ban (`42501`) & average sync verified live in Postgres tx |
| 14. Article reporting (`article_reports`) | **PASS** | **PASS** (`401` unauth) / **BLOCKED** (authed HTTP) | **PASS (DB/Unit)** / **BLOCKED (HTTP)** | Auth required (`401`), unique report per user verified |
| 15. Article & Profile Analytics (`/api/articles/[slug]/view`, `/api/analytics/track`) | **PASS** | **PASS** (`track` fixed to controlled `503`; `view` `200`) | **PASS** (unconfigured guard & Vitest) / **BLOCKED** (live DB write via HTTP) | `/api/analytics/track` unhandled `500` resolved & covered by 5 regression tests |

---

## 2. Core Database Record Preservation (`kgqkvetdhtvlkvktdind`)

| Table | Phase 7 Baseline | Phase 8 Post-Check | Drift |
|---|---|---|---|
| `auth.users` | `1` | `1` | `0` |
| `public.user_profiles` | `1` | `1` | `0` |
| `public.user_roles` | `1` | `1` | `0` |
| `public.profiles` | `2` | `2` | `0` |
| `public.profile_field_values` | `4` | `4` | `0` |
| `public.profile_media` | `1` | `1` | `0` |
| `public.submissions` | `2` | `2` | `0` |
| `public.articles` | `0` | `0` | `0` |
| `public.article_categories` | `18` | `18` | `0` |
| `public.article_tags` | `8` | `8` | `0` |
| `public.admin_settings` | `5` | `5` | `0` |
