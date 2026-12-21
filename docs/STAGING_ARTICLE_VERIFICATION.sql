-- =============================================================================
-- BizNexpedia Phase 5 Read-Only Staging Verification Script
-- Run ONLY against a separate STAGING Supabase project after applying:
--   1. supabase/migrations/202612170001_initial_schema.sql
--   2. supabase/migrations/202612170002_rls_and_storage.sql
--   3. supabase/migrations/202612170003_postgres_optimizations.sql
--   4. supabase/migrations/202612180001_articles_module.sql
--   5. supabase/migrations/202612190001_staging_security_remediation.sql
--   6. supabase/migrations/202612190002_articles_expansion.sql
--   7. supabase/seed.sql
-- Strictly READ-ONLY: executes SELECT checks only.
-- =============================================================================

-- 1. Confirm expected core + article + expansion tables exist with RLS enabled
SELECT
  schemaname,
  tablename,
  rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'categories', 'category_fields', 'admin_settings', 'user_profiles', 'user_roles',
    'profiles', 'payments', 'subscriptions', 'payment_webhook_events',
    'verification_requests', 'verification_documents', 'rate_limit_buckets',
    'article_categories', 'article_tags', 'article_authors', 'articles',
    'article_tag_relations', 'article_revisions', 'article_events', 'article_views',
    'article_ratings', 'article_reviews', 'article_comments', 'article_comment_reports',
    'author_applications', 'article_payments', 'article_subscriptions',
    'article_media', 'article_reports'
  )
ORDER BY tablename;

-- 2. Confirm seeded categories, article categories, and article_author_plan setting
SELECT COUNT(*) AS core_categories_count FROM public.categories;
SELECT COUNT(*) AS category_fields_count FROM public.category_fields;
SELECT setting_key, is_public FROM public.admin_settings ORDER BY setting_key;
SELECT slug, name, parent_id, is_featured, is_active FROM public.article_categories ORDER BY sort_order, name;

-- 3. Confirm Storage buckets exist
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('profile-media', 'verification-documents', 'article-media')
ORDER BY id;

-- 4. Confirm SECURITY DEFINER functions set explicit empty search_path
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = TRUE
ORDER BY p.proname;

-- 5. Confirm F-03 verification_documents INSERT policy checks vr.profile_id = verification_documents.profile_id
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'verification_documents',
    'author_applications',
    'article_payments',
    'article_subscriptions',
    'article_media',
    'article_reports',
    'articles'
  )
ORDER BY tablename, policyname;

-- 6. Confirm Storage policies on article-media include entitlement check
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
ORDER BY policyname;
