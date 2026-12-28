# BizNexpedia — Database Migration & Integrity Report

- **Timestamp:** 2026-12-28 12:55 IST
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Database Status:** `ACTIVE_HEALTHY`

---

## 1. Live vs. Local Migration Parity (`17/17` Applied Live)

| # | Local Migration File | Live Version (`schema_migrations`) | Status |
|---|---|---|---|
| 1 | `202612170001_initial_schema.sql` | `20261216233556` (`initial_schema`) | **APPLIED** |
| 2 | `202612170002_rls_and_storage.sql` | `20261216233646` (`rls_and_storage`) | **APPLIED** |
| 3 | `202612170003_postgres_optimizations.sql` | `20261216233714` (`postgres_optimizations`) | **APPLIED** |
| 4 | `202612180001_articles_module.sql` | `20261219081222` (`articles_module`) | **APPLIED** |
| 5 | `202612190001_staging_security_remediation.sql` | `20261219081255` (`staging_security_remediation`) | **APPLIED** |
| 6 | `202612190002_articles_expansion.sql` | `20261219081451` (`articles_expansion`) | **APPLIED** |
| 7 | `202612190003_runtime_security_hotfix.sql` | `20261219085649` (`runtime_security_hotfix`) | **APPLIED** |
| 8 | `202612190004_final_subscription_system.sql` | `20261219152359` (`final_subscription_system`) | **APPLIED** |
| 9 | `202612190005_user_avatar_storage_and_auto_profile.sql` | `20261219152448` (`user_avatar_storage_and_auto_profile`) | **APPLIED** |
| 10 | `202612190006_admin_subscription_management.sql` | `20261219152514` (`admin_subscription_management`) | **APPLIED** |
| 11 | `202612210001_manual_payment_mode.sql` | `20261221112910` (`202612210001_manual_payment_mode`) | **APPLIED** |
| 12 | `202612210002_profile_edit_requests.sql` | `20261221115833` (`202612210002_profile_edit_requests`) | **APPLIED** |
| 13 | `202612250001_doctor_profile_category.sql` | `20261225192010` (`202612250001_doctor_profile_category`) | **APPLIED** |
| 14 | `202612250002_security_remediation.sql` | `20261225192059` (`202612250002_security_remediation`) | **APPLIED** |
| 15 | [202612270001_individual_profile_enhancement.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612270001_individual_profile_enhancement.sql) | `20261226203207` (`202612270001_individual_profile_enhancement`) | **APPLIED & VERIFIED** |
| 16 | [202612280001_brand_profile_enhancement.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612280001_brand_profile_enhancement.sql) | `20261227111131` (`202612280001_brand_profile_enhancement`) | **APPLIED & VERIFIED** |
| 17 | [202612280002_dual_payment_gateway.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612280002_dual_payment_gateway.sql) | `20261228060045` (`202612280002_dual_payment_gateway`) | **APPLIED & VERIFIED** |

---

## 2. Database Backup Authorization & Recovery Note

- **Automatic Backups:** Unavailable — `Nexpedia` organization is on Supabase **Free** plan (`No backups`).
- **Explicit Owner Waiver:** Project owner explicitly authorized proceeding with `202612280001_brand_profile_enhancement.sql` without a full `pg_dump` backup. Pre-migration `public.get_public_profiles()` DDL, `brand` `category_fields`, storage buckets, and `Shridha BrandLift Technologies` (`dd3c403f-d1e9-4782-ada9-1373c70d3544`) field values were captured read-only beforehand.

---

## 3. Live Schema, RLS, Storage & Advisor State

- **RLS Coverage:** `43/43` `public` tables have `relrowsecurity = true`.
- **Categories (`public.categories`):** All `6` categories active (`IND=27`, `BIZ=6`, `BRD=33` [`1..5` legacy + `6..33` enhanced, `0` duplicate fields], `ORG=5`, `INS=5`, `DOC=15`; `91` total `category_fields`), `4` active profiles (`2` `IND`, `1` `BRD` `Shridha BrandLift Technologies`, `1` `DOC`).
- **RPC Verification:** `public.get_public_profiles()` (`SECURITY DEFINER`) has `EXECUTE` for `anon` (`true`) and `authenticated` (`true`), and filtering `p_category_slug='brand', p_industry='Media'` returns `Shridha BrandLift Technologies` cleanly.
- **Storage Buckets & Policies (`storage.buckets`, `storage.objects`):**
  - `article-media` (`public: true`, 5 MB, JPEG/PNG/WebP)
  - `profile-media` (`public: true`, 5 MB, JPEG/PNG/WebP)
  - `verification-documents` (`public: false`, 10 MB, PDF/JPEG/PNG/WebP)
  - All `10` hardened `storage.objects` policies remain intact.
- **Advisors (`get_advisors`):** Zero new security or performance warnings introduced by `202612280002`. Pre-existing notices remain: `auth_leaked_password_protection` (`WARN`), intentional `SECURITY DEFINER` RPC lints (`0028` x13, `0029` x22), `rate_limit_buckets` (`0008` x1 `INFO`), `user_profiles` (`auth_rls_initplan` `WARN`), and `50` low-traffic `unused_index` `INFO` notes (including newly added covering FK indexes `idx_payments_refunded_by` and `idx_article_payments_refunded_by`).

---

## 4. Applied Brand Migration Verification (`202612280001_brand_profile_enhancement.sql`)

- Forward-only, idempotent `ON CONFLICT (category_id, field_key) DO UPDATE` adding **`28`** enhanced Brand fields (`sort_order` `6..33`) under `slug = 'brand'` (`33` total live BRD fields).
- Preserved existing `5` `BRD` fields (`sort_order` `1..5`) and all `5` populated values on `Shridha BrandLift Technologies`.
- Left `IND`, `BIZ`, `ORG`, `INS`, and `DOC` untouched.
- Extended `public.get_public_profiles(...)` `p_city` & `p_industry` filters cleanly while preserving signature, `SECURITY DEFINER`, `SET search_path = ''`, and `GRANT EXECUTE` permissions.
