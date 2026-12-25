# BizNexpedia — Production Security Remediation Report & Deployment Plan

- **Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Preparation Date:** 2026-12-25
- **Status:** Preparation complete — **NO SQL executed or migrations applied to production**

---

## 1. Complete Security Findings Report

### A. Live Production Advisories (`get_issues` / `list_migrations` on `kgqkvetdhtvlkvktdind`)
1. **Leaked Password Protection Disabled (`auth_leaked_password_protection`, Warning)**
   - Supabase Auth HaveIBeenPwned compromised-password check is disabled.
   - Reference: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
2. **`public.rls_auto_enable()` Callable by `anon` and `authenticated` (`lint 0028 / 0029`, Warning)**
   - Platform `SECURITY DEFINER` event-trigger helper `public.rls_auto_enable()` is exposed via `/rest/v1/rpc/rls_auto_enable` to `anon` and `authenticated`.
   - Reference: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
3. **Intentional `SECURITY DEFINER` RPCs Flagged by Linter (`lint 0028 / 0029`, Warning)**
   - 13 public read RPCs (`get_public_*`, `get_published_category_counts`, `is_published_*`) and 7 authenticated RLS helpers (`is_admin`, `is_editorial_staff`, `has_role`, `is_approved_article_author`, `can_author_articles`, `can_submit_articles`, `has_article_upload_entitlement`) are intentionally callable by `anon`/`authenticated`.
   - **Actionable leak found:** `get_public_article_reviews` and `get_public_article_comments` returned `user_id` (`auth.users.id`) to `anon` and other readers, unlike `get_public_reviews`.
4. **Multiple Permissive `SELECT` Policies (`lint 0006`, Warning — 12 tables)**
   - `admin_settings`, `article_authors`, `article_categories`, `article_tag_relations`, `article_tags`, `categories`, `category_fields`, `profile_edit_requests`, `profile_field_values`, `profile_media`, `profile_sections`, `user_roles` evaluated two permissive `SELECT` policies per query (11 due to `FOR ALL` overlapping `FOR SELECT`; 1 due to two `FOR SELECT` policies on `profile_edit_requests`, where `public.is_editorial_staff()` was also unwrapped).
5. **Unindexed Foreign Keys (`lint 0001`, Info — 24 FKs)**
   - Missing covering indexes across `article_*`, `author_applications`, `profile_edit_requests`, and `subscription_requests`.
6. **Unused Indexes (`lint 0005`, Info — 26 indexes) & `rls_enabled_no_policy` (`lint 0008`, Info — `public.rate_limit_buckets`)**
   - `rate_limit_buckets` is intentionally locked down to `service_role` via `consume_rate_limit()`.
   - The 26 unused indexes are mostly partial discovery/trigram/scheduler indexes (`idx_profiles_pub_*`, `idx_articles_pub_*`, `idx_payment_webhook_events_failed`) on low-row-count tables and are **intentionally retained**.
7. **Live Migration Drift**
   - Production has 12 applied migrations through `20261221115833` (`202612210002_profile_edit_requests`); `supabase/migrations/202612250001_doctor_profile_category.sql` is pending deployment.

### B. Migration & RLS Audit Findings
1. **Review/Comment Moderation Bypass & Self-Unhiding (`article_reviews`, `article_comments`)**
   - `202612180001_articles_module.sql`: `INSERT` allowed `status IN ('pending', 'approved')` regardless of `article_module_config` (`pre_moderated`), and `UPDATE` allowed owners to set `moderated_by = NULL, status = 'approved'` on previously hidden/rejected rows, or alter `moderation_note`, `article_id`, `parent_id`, `rating_id`, or un-delete deleted comments.
2. **Article `INSERT` Forgery & `author_profile_id` Impersonation (`public.articles`)**
   - `202612180001` `INSERT` policy was never updated after `202612190002_articles_expansion.sql` and `202612190004_final_subscription_system.sql` (which allowed all non-suspended users to draft). Non-staff could insert drafts with `is_editors_pick = true`, `is_scheduled = true`, `view_count`, `rating_*`, `editor_notes`, `rejected_reason`, or another author's `author_profile_id`.
   - `guard_article_privileged_columns()` (`BEFORE UPDATE`) did not guard `author_profile_id`, `editor_notes`, or `rejected_reason`.
3. **`user_profiles.account_type` & `INSERT` / `UPDATE` Hardening (`public.user_profiles`)**
   - `202612190005_user_avatar_storage_and_auto_profile.sql` granted full-table `INSERT` with only `WITH CHECK (id = (SELECT auth.uid()))`, permitting direct client `INSERT` with `account_type = 'business'`, `is_active = false`, or spoofed `email`.
   - Added a `BEFORE UPDATE` `SECURITY INVOKER` trigger (`guard_user_profile_privileged_columns`) to block non-admin changes to `id`, `email`, `account_type`, and `is_active`.
4. **Directory `profiles` & `profile_field_values` Gaps**
   - `202612170002_rls_and_storage.sql` `profiles` `INSERT` allowed `payment_status = 'not_required'` even if `categories.is_paid_required = TRUE`.
   - `guard_profile_privileged_columns()` did not block non-admins from changing `category_id`, `rejected_reason`, or `suspended_reason`.
   - `profile_field_values` write policies did not verify `p.deleted_at IS NULL`, `p.publication_status = 'unpublished'`, or that `field_id` belongs to `p.category_id`.
   - `public.reviews` lacked a self-review prevention trigger (`prevent_self_profile_review`).
   - `public.author_applications` `UPDATE` did not guard `reviewer_notes` / `more_info_request` from applicant edits.
5. **Storage Bucket (`storage.objects`) Hardening**
   - `verification-documents` `UPDATE` allowed overwriting `${auth.uid()}/payment-proof/...` objects already linked to `public.subscription_requests.proof_storage_path`.
   - `article-media` `DELETE` allowed authors to delete images linked to submitted or published articles.
   - `profile-media` and `article-media` `SELECT` allowed `anon` bucket-wide listing of draft/unpublished/deleted object paths.

---

## 2. Before / After Policy & Function Comparison

| Target | Before (`kgqkvetdhtvlkvktdind` + repo) | After ([202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql)) |
|---|---|---|
| `public.rls_auto_enable()` | Executable by `PUBLIC`, `anon`, `authenticated` | `EXECUTE` revoked from `PUBLIC`, `anon`, `authenticated` (idempotent guard) |
| `get_public_article_reviews` / `get_public_article_comments` | Returned raw `user_id` UUID to `anon` and all readers | Masks `user_id` as `NULL` unless caller is row owner (`auth.uid()`) or `is_admin()` |
| `article_reviews` / `article_comments` (`INSERT`, `UPDATE`) | Client could insert `'approved'` in `pre_moderated` mode, or self-approve/un-hide via `UPDATE` | `is_valid_article_engagement_initial_status()` enforces `pre_moderated`; `guard_article_*_mutation()` + RLS block editing moderated rows or changing status/note/parent/rating_id |
| `public.reviews` (`INSERT`, `UPDATE`) | No DB trigger blocking self-review | `trg_prevent_self_profile_review` blocks profile owner from reviewing own profile |
| `public.articles` (`INSERT`, `UPDATE`) | `INSERT` didn't lock `is_editors_pick`, `is_scheduled`, counters, `editor_notes`, `author_profile_id`; `UPDATE` didn't guard `author_profile_id` / `editor_notes` / `rejected_reason` | Non-staff `INSERT` locked to clean draft defaults + own `author_profile_id`; `guard_article_privileged_columns()` + `UPDATE` policy enforce `author_profile_id` ownership and editorial immutability |
| `public.user_profiles` (`INSERT`, `UPDATE`) | `INSERT` allowed any `account_type`, `is_active`, `email`; `UPDATE` relied on column grants only | Client `INSERT` locked to `account_type = 'individual'`, `is_active = TRUE`, JWT-matching `email`; `trg_guard_user_profile_privileged_columns` enforces immutability on `UPDATE` |
| `public.profiles` & `profile_field_values` | `profiles` `INSERT` didn't check `categories.is_paid_required`; `UPDATE` allowed mutating `category_id` / reasons; `profile_field_values` didn't bind `field_id` to `p.category_id` | `INSERT` checks `is_paid_required = FALSE` when `not_required`; `guard_profile_privileged_columns()` locks `category_id`, `rejected_reason`, `suspended_reason`; `profile_field_values` binds `cf.category_id = p.category_id` and `p.deleted_at IS NULL` |
| `public.author_applications` (`UPDATE`) | Applicant could alter `reviewer_notes` / `more_info_request` | `trg_guard_author_application_mutation` restricts reviewer metadata to admins/server |
| `storage.objects` (`verification-documents`, `article-media`, `profile-media`) | `payment-proof` overwritable; published `article-media` deletable; public buckets listable across drafts | Overwrite blocked if in `subscription_requests.proof_storage_path`; `article-media` delete blocked for non-draft/published articles; `SELECT` scoped to published media, own folder, or staff |
| 12 tables with duplicate `SELECT` policies | `FOR ALL` + `FOR SELECT` caused 2 permissive `SELECT` checks; `profile_edit_requests` had unwrapped `is_editorial_staff()` | Split `FOR ALL` into `INSERT`/`UPDATE`/`DELETE` (11 tables); consolidated `profile_edit_requests` `SELECT` with `(SELECT public.is_editorial_staff())` |
| 24 unindexed FKs | Missing covering indexes (`lint 0001`) | Added 24 `CREATE INDEX IF NOT EXISTS` covering indexes |

---

## 3. Phase 3 — Authentication Configuration Instructions (Manual Dashboard Steps)

Do **not** change Auth settings automatically. Apply these manually in the Supabase Dashboard for project `kgqkvetdhtvlkvktdind`:

1. **Enable Leaked Password Protection (HaveIBeenPwned)**
   - Open **Supabase Dashboard → Project `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`) → Authentication → Sign In / Providers (or Security / Password Settings)**.
   - Enable **Prevent sign-ups and password changes with leaked passwords** (HaveIBeenPwned.org integration).
2. **Password Strength Requirements**
   - Set **Minimum password length** to at least **8 characters** (matching [src/app/api/account/route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/account/route.ts#L19-L21) and registration validation — optionally **10–12** if you also update frontend/API Zod schemas).
   - Require mixed character classes (**Lowercase, uppercase letters, digits, and symbols** — or at minimum lowercase, uppercase, and digits) consistent with your registration UI hints.
3. **Verify Email Confirmation & Redirect Allowlist**
   - Confirm **Confirm email** is enabled and **Redirect URLs** only allow your exact production/staging domains (`/auth/callback`).

---

## 4. Test Cases & Expected Results

Full SQL verification script: [20261225_SECURITY_REMEDIATION_VERIFICATION.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql).

| Role / Persona | Test Scenario | Expected Result |
|---|---|---|
| `anon` | Call `get_public_articles`, `get_public_article_comments`, `get_public_profiles` | Succeeds; `user_id` in article comments/reviews is `NULL` |
| `anon` | Call `public.rls_auto_enable()` or `SELECT` `public.articles` / `public.profiles` | Fails (`insufficient_privilege`) |
| `authenticated` (normal) | Update `user_profiles.account_type = 'business'`, or un-hide moderated review/comment | Denied (`insufficient_privilege` / `raise_exception` / `0` rows) |
| `authenticated` (Individual Free) | Insert clean article draft; attempt `editorial_status = 'submitted'` or forged counters | Draft insert succeeds; submission & forged insert fail |
| Profile owner | Insert self-review on `public.reviews` or alter `rejected_reason` on published profile | Denied (`42501` / `raise_exception`) |
| Approved author | Create draft + submit own article; attempt to set another author's `author_profile_id` or `approved`/`published` | Own submit succeeds; cross-author `author_profile_id` & self-publish fail |
| Editor | Move submitted article to `under_review` with `editor_notes`; attempt `user_roles` escalation | Editorial update succeeds; `user_roles` insert denied |
| Admin | Moderate review, approve/publish article, update `user_profiles.account_type` | All succeed |
| Unauthorized user | Read `audit_logs`, read others' drafts, delete others' comments, spoof `user_profiles` `INSERT` | `0` rows / denied |

---

## 5. Remaining Risks & Deployment Instructions

### Remaining Risks & Design Notes
1. **Signup `account_type` selection (`register/route.ts` & `handle_new_auth_user`)**: By product design (`/auth/register`), new users choose `individual` or `business` at signup, which grants `Business Free` article-submission eligibility (`can_submit_articles()`). Post-signup mutation is now blocked at the DB layer; if you later want `business` accounts to require verification or payment before submitting articles, update `can_submit_articles()` in a future migration.
2. **Legacy `ensureUserProfile()` fallback (`src/lib/auth/ensure-user-profile.ts`)**: When `SUPABASE_SERVICE_ROLE_KEY` is configured (standard in production), `ensureUserProfile` writes as `service_role`. Note that `src/app/api/account/route.ts` (`PATCH`) accepts an optional `accountType` field using the user's `supabase` client — with this migration (and existing column grants), direct user updates to `account_type` are blocked (`42501`), so any intentional admin/user account-type change must go through a dedicated `service_role` flow.
3. **26 Unused Indexes (`lint 0005`)**: Kept intentionally because production tables currently have low row counts and partial discovery/scheduler indexes will be exercised as traffic grows. Re-evaluate via `pg_stat_user_indexes` after sustained production traffic.

### Safe Deployment Order (When You Approve)
1. **Apply pending migration first:** [202612250001_doctor_profile_category.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250001_doctor_profile_category.sql) (if not already deployed to production).
2. **Apply remediation migration:** [202612250002_security_remediation.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612250002_security_remediation.sql).
3. **Run verification script:** Execute [20261225_SECURITY_REMEDIATION_VERIFICATION.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql) (Section A read-only checks + Section B `BEGIN ... ROLLBACK` suite).
4. **Re-run Supabase Advisors (`get_issues`)** and confirm `0028` (only intentional public RPCs), `0006` (0 tables), and `0001` (0 FKs) are cleared.
5. **Enable Auth protections** manually in Supabase Dashboard (Section 3 above).
