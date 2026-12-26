# BizNexpedia — Live Feature Verification Report

- **Date:** 2026-12-27 02:09 IST
- **Target URL:** `https://biznexpedia.com`
- **Live Release Verified:** `c124bcd` *(verified live after Hostinger rebuilt from `origin/main` — `/profiles/vaibhav-gadhave-734518` renders enhanced IND sections `"Core Skills"` / `"Specialization & Skills"`)*
- **Verification Scope:** Honest accounting separating **live production observations** (HTTP requests + Supabase read-only queries/advisors) from **mocked/local Vitest verification** and **blocked interactive browser/authenticated production tests**.

---

## 1. Public Website & Routing (Live Production)

| Route / Endpoint | Live HTTP Result | Status | Notes |
|---|---|---|---|
| `GET /api/health` | `200 OK` | **PASS** | `ok: true`, `databaseReachable: true`, `emailConfigured: true`, `cronConfigured: true`, `paymentMode: "manual"` |
| `GET /` (Homepage) | `200 OK` | **PASS** | Renders cleanly; includes Doctor category discovery |
| `GET /explore` | `200 OK` | **PASS** | Renders directory & Doctor filter presence |
| `GET /categories/individual`, `/business`, `/brand`, `/organisation`, `/institution`, `/doctor` | `200 OK` (all 6) | **PASS** | All six categories serve live HTTP `200` |
| `GET /api/categories` | `200 OK` | **PASS** | Returns active categories JSON including `"doctor"` |
| `GET /profiles/vaibhav-gadhave-734518` (`IND`) & `/profiles/shridha-brandlift-technologies-1871ac` (`BRD`) | `200 OK` | **PASS** | Live `Vaibhav Gadhave` page renders enhanced IND `PublicProfileView` cards (`MATCHED_IND_SSR=True`) from `c124bcd` |
| `GET /api/profiles` & `GET /api/cron/subscriptions` (unauthenticated) | `401 Unauthorized` | **PASS** | Protected API and cron bearer endpoints block unauthenticated requests |
| `GET /articles` & `GET /api/articles` | `200 OK` | **PASS** | Articles listing & JSON feed load cleanly |
| `GET /pricing`, `/contact`, `/about`, `/privacy`, `/terms`, `/services` | `200 OK` (all 6) | **PASS** | Public informational, legal, and contact pages load cleanly |
| `GET /auth/login` & `GET /auth/register` | `200 OK` | **PASS** | Pages load cleanly; zero `localhost:3000` or `0.0.0.0` strings in SSR output |
| `GET /robots.txt` & `GET /sitemap.xml` | `200 OK` | **PASS** | `sitemap.xml` includes `/categories/doctor` |
| `GET /dashboard`, `/admin`, `/dashboard/profiles/new` (unauthenticated) | `307 Temporary Redirect` | **PASS** | Redirects to `https://biznexpedia.com/auth/login?redirect=...` (HTTPS, zero `localhost`) |

---

## 2. Doctor Profile Module (`DOC`) Verification

| Check | Live Production Status | Local / Automated Status | Details |
|---|---|---|---|
| `doctor` category & 15 `category_fields` in live DB | **PASS** | **PASS** | Live DB query confirms `doctor` (`DOC`, `is_paid_required: false`) and 15 seeded fields |
| Private field flags (`is_public = false`) | **PASS** | **PASS** | Verified `medical_registration_number`, `medical_registration_council`, and `declaration_accepted` have `is_public: false` in live `category_fields` |
| Public `/categories/doctor` & `get_public_profiles` RPC | **PASS** | **PASS** | `/categories/doctor` returns `200`; live `get_public_profiles(NULL, 'doctor', ..., 'Mumbai', ..., 'Cardiology')` executes without error (`0` published doctors currently) |
| Interactive 8-section UI, draft save, edit, preview, declaration validation, submit, photo upload | **BLOCKED / NOT TESTED** | **PASS** (`tests/doctor-profile.test.ts`, mocked) | Chrome DevTools MCP could not attach (`DevToolsActivePort` missing) and no dedicated live test account credentials/cleanup authorization were provided for creating live users/profiles |
| Admin review, approval, verification badge separation, search of approved live Doctor | **BLOCKED / NOT TESTED** | **PASS** (`tests/doctor-profile.test.ts`, mocked) | Live authenticated admin session unavailable; badge separation & no-auto-verify logic verified in code & mocked Vitest suite |

---

## 3. Existing Functionality Regression

| Feature Area | Live Production Status | Local / Automated Status | Notes |
|---|---|---|---|
| **Individual (`IND`) Enhancement & Migration** (`202612270001` / `20261226203207`) | **PASS** (`15/15` migrations, `27` `IND` fields, live `Vaibhav Gadhave` renders cleanly) / **NOT TESTED** (Interactive QA login/submit) | **PASS** (`6/6` tests in `tests/individual-profile.test.ts`) | Verified all 27 IND fields in live DB, `get_public_profiles()` JSON search, live SSR IND rendering, and full 8-section local test suite; interactive authenticated browser E2E awaits QA account |
| `IND`, `BIZ`, `BRD`, `ORG`, `INS` category pages & existing live `IND`/`BRD` profiles | **PASS** | **PASS** | All 5 category pages + `/categories/doctor` + `/about`, `/privacy`, `/terms`, `/pricing`, `/contact` return live HTTP `200` |
| Trainer / Teacher separation & `Doctor` isolation | **NOT TESTED** (live UI) | **PASS** (`tests/doctor-profile.test.ts`) | Verified form HTML excludes Trainer/Teacher and preserves all 5 legacy categories |
| Article authoring, editorial moderation, comments, reviews, revisions | **NOT TESTED** (live UI) | **PASS** (`tests/articles-*.test.ts`, `stabilization-regression.test.ts`) | Public `/articles` & `/api/articles` return `200`; write flows verified only via mocked tests |
| Profile correction requests & post-approval staged edits | **NOT TESTED** (live UI) | **PASS** (`tests/profile-edit-requests.test.ts`) | Verified in code & mocked tests |
| Google OAuth end-to-end login on `https://biznexpedia.com` | **BLOCKED / NOT TESTED** | **PASS** (`tests/google-oauth-auth.test.ts`) | Interactive browser login unavailable; Supabase Auth Redirect URLs / Google consent requires manual browser verification |
| Manual payment workflow (`PAYMENT_MODE=manual`) | **NOT TESTED** (live UI) | **PASS** (`tests/manual-payment-and-hostinger.test.ts`) | Live `/api/health` confirms `PAYMENT_MODE=manual`; no real manual payment or test proof submitted in production |
| Razorpay live checkout & webhook | **BLOCKED / NOT TESTED** | **PASS** (`tests/razorpay-and-cron.test.ts`) | Live `/api/health` reports `razorpayConfigured: false`, `webhookConfigured: false` (`PAYMENT_MODE=manual`) |
| Resend email notifications | **NOT TESTED** | **PASS** (code review) | Live `/api/health` confirms `emailConfigured: true`; no live transactional emails triggered during verification |
| Supabase Storage buckets & policies | **PASS** (config/RLS) / **NOT TESTED** (live binary upload) | **PASS** (`tests/security-remediation.test.ts`) | All 3 buckets and updated `storage.objects` policies verified on live Postgres; authenticated binary upload not executed |

---

## 4. Security Verification (Phase 6)

| Check | Status | Details |
|---|---|---|
| Unauthenticated API access guards | **PASS** | `GET /api/profiles`, `PATCH /api/account`, `POST /api/admin/roles`, `GET /api/cron/subscriptions` all return `401` |
| `public.rls_auto_enable()` privilege revocation | **PASS** | Confirmed `EXECUTE = false` for `anon`, `authenticated`, `service_role` on live DB |
| RLS policies on `profiles`, `user_profiles`, `articles`, `article_reviews`, `article_comments`, `reviews`, `storage.objects` | **PASS** | Inspected live `pg_catalog.pg_policies`; Section A checks show `0` duplicate permissive `SELECT` policies and `24` FK indexes |
| Doctor medical registration privacy (`is_public = false`) | **PASS** | Confirmed on live `category_fields` (`medical_registration_number`, `medical_registration_council`, `declaration_accepted`) |
| Section B SQL role simulation (`auth.users` `ROLLBACK` suite) | **NOT TESTED** | Not executed against production `kgqkvetdhtvlkvktdind` to avoid synthetic `auth.users` writes on live DB |
| Supabase Auth Leaked Password Protection | **BLOCKED** | Reported `WARN` by live `get_advisors`; requires manual toggle in Supabase Dashboard Auth settings |
