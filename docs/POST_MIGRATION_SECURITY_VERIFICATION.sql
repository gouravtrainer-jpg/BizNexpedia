-- =============================================================================
-- BizNexpedia — Post-Migration Read-Only Security & Integrity Verification Script
-- File: docs/POST_MIGRATION_SECURITY_VERIFICATION.sql
--
-- IMPORTANT:
--   * Strictly READ-ONLY (SELECT statements only).
--   * Contains NO INSERT, UPDATE, DELETE, ALTER, DROP, CREATE, GRANT, REVOKE,
--     or mutating function calls.
--   * Run manually after applying migrations 0001 -> 0002 -> 0003 and seed.sql
--     on Supabase project: kgqkvetdhtvlkvktdind.
-- =============================================================================

-- 1. TABLE PRIVILEGES (Verify baseline REVOKE, no TRUNCATE/TRIGGER/REFERENCES/MAINTAIN,
--    no anon SELECT on profiles/reviews, and audit_logs service_role SELECT/INSERT only)
SELECT
  grantee,
  table_name,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS granted_privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
GROUP BY grantee, table_name
ORDER BY table_name, grantee;

-- 2. COLUMN-LEVEL PRIVILEGES (Verify column-scoped UPDATE on user_profiles & notifications)
SELECT
  grantee,
  table_name,
  column_name,
  privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
ORDER BY table_name, grantee, privilege_type, column_name;

-- 3. FUNCTION EXECUTION ACLs & SEQUENCE PERMISSIONS
SELECT
  p.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_catalog.array_to_string(p.proacl, ', ') AS raw_acl
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY p.proname;

SELECT
  c.relname AS sequence_name,
  pg_catalog.array_to_string(c.relacl, ', ') AS sequence_acl
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'S'
ORDER BY c.relname;

-- 4. DEFAULT PRIVILEGES FOR FUTURE OBJECTS IN SCHEMA public
SELECT
  pg_catalog.pg_get_userbyid(d.defaclrole) AS grantor,
  n.nspname AS schema_name,
  d.defaclobjtype AS object_type,
  pg_catalog.array_to_string(d.defaclacl, ', ') AS default_acl
FROM pg_catalog.pg_default_acl d
LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace
WHERE n.nspname = 'public' OR d.defaclnamespace = 0
ORDER BY grantor, schema_name NULLS FIRST, object_type;

-- 5. RLS ENABLEMENT, POLICIES & ABSENCE OF NON-INVOKER PUBLIC VIEWS
SELECT
  tablename,
  rowsecurity AS rls_enabled
FROM pg_catalog.pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT
  table_name AS remaining_public_view
FROM information_schema.views
WHERE table_schema = 'public';

SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expr,
  with_check AS with_check_expr
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 6. STORAGE BUCKET CONFIGURATION (profile-media = public, verification-documents = private)
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
ORDER BY id;

-- 7. STORAGE OBJECT RLS POLICIES
SELECT
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expr,
  with_check AS with_check_expr
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
ORDER BY policyname;

-- 8. SECURITY DEFINER FUNCTION CONFIGURATION (Empty search_path, owner = postgres)
SELECT
  p.proname AS function_name,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = TRUE
ORDER BY p.proname;

-- 9. AUDIT LOG IMMUTABILITY TRIGGER & AUTH USER SYNC TRIGGER
SELECT
  c.relname AS table_name,
  t.tgname AS trigger_name,
  p.proname AS trigger_function,
  t.tgenabled AS trigger_state
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND (
    (n.nspname = 'public' AND c.relname IN ('audit_logs', 'profiles'))
    OR (n.nspname = 'auth' AND c.relname = 'users')
  )
ORDER BY c.relname, t.tgname;

-- 10. REQUIRED SEED RECORDS & EXTENSIONS VERIFICATION
SELECT
  e.extname,
  n.nspname AS extension_schema,
  e.extversion
FROM pg_catalog.pg_extension e
JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname IN ('pgcrypto', 'pg_trgm')
ORDER BY e.extname;

SELECT
  (SELECT count(*) FROM public.categories) AS seeded_categories,
  (SELECT count(*) FROM public.category_fields) AS seeded_category_fields,
  (SELECT count(*) FROM public.admin_settings) AS seeded_admin_settings;

SELECT slug, name, is_paid_required, default_plan_amount_paise, validity_days, is_active
FROM public.categories
ORDER BY sort_order;
