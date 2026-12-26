# BizNexpedia — Database Migration & Integrity Report

- **Timestamp:** 2026-12-27 01:58 IST
- **Supabase Project:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Database Status:** `ACTIVE_HEALTHY`

---

## 1. Live vs. Local Migration Parity (`15/15` Applied)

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

---

## 2. Database Backup Authorization & Recovery Note

- **Automatic Backups:** Unavailable — `Nexpedia` organization is on Supabase **Free** plan (`LAST BACKUP: No backups`).
- **Explicit Owner Waiver:** Project owner explicitly authorized proceeding with `202612270001_individual_profile_enhancement.sql` without a full `pg_dump` backup. Pre-migration `public.get_public_profiles()` DDL and the `6` original `individual` field definitions were captured read-only beforehand.

---

## 3. Live Schema, RLS, Storage & Advisor State

- **RLS Coverage:** `43/43` `public` tables have `relrowsecurity = true`.
- **Categories (`public.categories`):** All `6` categories active (`IND=27` [`1..6` legacy + `7..27` enhanced], `BIZ=6`, `BRD=5`, `ORG=5`, `INS=5`, `DOC=15`, `63` total `category_fields`), `6` total / `3` active `profiles` (`1` IND profile intact).
- **RPC Verification:** `public.get_public_profiles()` is executable by `anon`, `authenticated`, `service_role` and returns `1` published `IND` profile cleanly.
- **Storage Buckets & Policies (`storage.buckets`, `storage.objects`):**
  - `article-media` (`public: true`, 5 MB, JPEG/PNG/WebP)
  - `profile-media` (`public: true`, 5 MB, JPEG/PNG/WebP)
  - `verification-documents` (`public: false`, 10 MB, PDF/JPEG/PNG/WebP)
  - All `10` hardened `storage.objects` policies verified live (`Owners and admins read verification-documents`, `Users upload/update/delete own profile-media`, etc.).
- **Advisors (`get_advisors`):**
  - **Security:** `auth_leaked_password_protection` (`WARN`, Auth setting disabled in dashboard); intentional `SECURITY DEFINER` RPC lints (`0028` x13, `0029` x22) and `rate_limit_buckets` (`0008` x1 `INFO`).
  - **Performance:** Single `auth_rls_initplan` `WARN` on `public.user_profiles` (`Users insert own profile row`), plus `50` low-traffic `unused_index` `INFO` notes (`0` duplicate permissive policies).

---

## 4. Pending Migration Readiness (`202612270001_individual_profile_enhancement.sql`)

- Forward-only, idempotent `ON CONFLICT (category_id, field_key) DO UPDATE` adding the `21` enhanced IND fields (`sort_order` `7..27`) under `slug = 'individual'`.
- Preserves existing `6` IND fields (`sort_order` `1..6`) and existing `profile_field_values`.
- Leaves `BIZ`, `BRD`, `ORG`, `INS`, and `DOC` untouched.
- Preserves `public.get_public_profiles(...)` signature, `SECURITY DEFINER`, `SET search_path = ''`, and `GRANT EXECUTE` to `anon, authenticated, service_role`.
