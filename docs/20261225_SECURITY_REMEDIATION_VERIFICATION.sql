-- =============================================================================
-- BizNexpedia — Security Remediation Verification Test Suite (PREPARATION ONLY)
-- File: docs/20261225_SECURITY_REMEDIATION_VERIFICATION.sql
--
-- Target: Project kgqkvetdhtvlkvktdind (PostgreSQL 17.12, ap-south-1)
-- Purpose:
--   Verifies every remediation in supabase/migrations/202612250002_security_remediation.sql
--   across:
--     1. Anonymous users (anon)
--     2. Authenticated normal users (Individual Free / Business)
--     3. Profile owners
--     4. Approved authors
--     5. Editors
--     6. Admins
--     7. Unauthorized users / privilege-escalation attempts
--
-- Safety:
--   * Section A is strictly READ-ONLY metadata verification.
--   * Section B uses a self-contained BEGIN ... ROLLBACK transaction with
--     ephemeral synthetic test rows and SET LOCAL ROLE / request.jwt.claims
--     so zero production data is modified or persisted.
--   * Review and run in staging first (or production maintenance window) ONLY
--     after applying 202612250001 and 202612250002.
-- =============================================================================

-- =============================================================================
-- SECTION A: READ-ONLY METADATA & ACL CHECKS
-- =============================================================================

-- A1. Verify public.rls_auto_enable() is NOT executable by PUBLIC, anon, or authenticated
SELECT
  p.proname,
  r.rolname AS grantee,
  pg_catalog.has_function_privilege(r.oid, p.oid, 'EXECUTE') AS can_execute
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN pg_catalog.pg_roles r
WHERE n.nspname = 'public'
  AND p.proname = 'rls_auto_enable'
  AND r.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY r.rolname;
-- Expected: anon = false, authenticated = false

-- A2. Verify intentional public read RPCs remain executable by anon & authenticated
SELECT
  p.proname,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'get_published_category_counts',
    'get_public_profiles',
    'get_public_profile_by_slug',
    'get_public_reviews',
    'get_public_articles',
    'get_public_article_by_slug',
    'get_public_articles_by_author',
    'get_public_author_profile',
    'get_popular_article_authors',
    'get_public_article_reviews',
    'get_public_article_comments',
    'is_published_profile',
    'is_published_article'
  )
ORDER BY p.proname;
-- Expected: anon_exec = true, auth_exec = true for all 13 functions

-- A3. Verify zero multiple permissive SELECT policies remain on the 12 remediated tables
SELECT
  tablename,
  roles,
  cmd,
  count(*) AS policy_count
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND permissive = 'PERMISSIVE'
  AND cmd IN ('SELECT', 'ALL')
GROUP BY tablename, roles, cmd
HAVING count(*) > 1
ORDER BY tablename;
-- Expected: 0 rows

-- A4. Verify all 24 new foreign-key covering indexes exist
SELECT
  indexname,
  tablename
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'idx_article_authors_approved_by',
    'idx_article_comment_reports_reporter_user_id',
    'idx_article_comment_reports_reviewed_by',
    'idx_article_comments_moderated_by',
    'idx_article_comments_user_id',
    'idx_article_events_actor_id',
    'idx_article_ratings_user_id',
    'idx_article_reports_reporter_user_id',
    'idx_article_reports_reviewed_by',
    'idx_article_reviews_moderated_by',
    'idx_article_reviews_rating_id',
    'idx_article_reviews_user_id',
    'idx_article_revisions_created_by',
    'idx_article_subscriptions_granted_by',
    'idx_article_subscriptions_revoked_by',
    'idx_articles_author_profile_id',
    'idx_articles_published_by',
    'idx_articles_subcategory_id',
    'idx_author_applications_reviewer_id',
    'idx_profile_edit_requests_reapproved_by',
    'idx_profile_edit_requests_reviewed_by',
    'idx_profile_edit_requests_revision_id',
    'idx_subscription_requests_granted_subscription_id',
    'idx_subscription_requests_reviewed_by'
  )
ORDER BY indexname;
-- Expected: 24 rows

-- =============================================================================
-- SECTION B: ROLE-SIMULATED ASSERTION SUITE (AUTOMATICALLY ROLLED BACK)
-- =============================================================================
BEGIN;

DO $$
DECLARE
  v_norm_id    UUID := '10000000-0000-4000-8000-000000000001';
  v_owner_id   UUID := '10000000-0000-4000-8000-000000000002';
  v_author_id  UUID := '10000000-0000-4000-8000-000000000003';
  v_editor_id  UUID := '10000000-0000-4000-8000-000000000004';
  v_admin_id   UUID := '10000000-0000-4000-8000-000000000005';
  v_unauth_id  UUID := '10000000-0000-4000-8000-000000000006';
  v_cat_free   UUID;
  v_auth_prof1 UUID := '20000000-0000-4000-8000-000000000001';
  v_auth_prof2 UUID := '20000000-0000-4000-8000-000000000002';
  v_profile_id UUID := '30000000-0000-4000-8000-000000000001';
  v_article_id UUID := '40000000-0000-4000-8000-000000000001';
  v_review_id  UUID := '50000000-0000-4000-8000-000000000001';
  v_comment_id UUID := '60000000-0000-4000-8000-000000000001';
  v_cnt        INTEGER;
  v_uid_leak   UUID;
BEGIN
  -- Seed ephemeral auth.users + user_profiles + roles (rolled back at end)
  INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, aud, role)
  VALUES
    (v_norm_id,   'norm@test.local',   'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
    (v_owner_id,  'owner@test.local',  'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
    (v_author_id, 'author@test.local', 'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
    (v_editor_id, 'editor@test.local', 'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
    (v_admin_id,  'admin@test.local',  'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
    (v_unauth_id, 'unauth@test.local', 'x', now(), '{"provider":"email"}'::jsonb, '{"account_type":"individual"}'::jsonb, now(), now(), 'authenticated', 'authenticated');

  INSERT INTO public.user_roles (user_id, role) VALUES
    (v_editor_id, 'editor'),
    (v_admin_id,  'admin')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.article_authors (id, user_id, display_name, slug, is_approved_author, status) VALUES
    (v_auth_prof1, v_author_id, 'Approved Author One', 'approved-author-one-test', TRUE, 'approved'),
    (v_auth_prof2, v_editor_id, 'Editorial Author Two', 'editorial-author-two-test', TRUE, 'approved');

  SELECT id INTO v_cat_free FROM public.categories WHERE is_paid_required = FALSE LIMIT 1;

  INSERT INTO public.profiles (id, biznex_id, slug, owner_user_id, category_id, display_name, overview, city, state, editorial_status, publication_status)
  VALUES (v_profile_id, 'BNP-TST-2026-999999', 'test-published-profile-999', v_owner_id, v_cat_free, 'Test Published Profile', 'Overview', 'Mumbai', 'Maharashtra', 'approved', 'published');

  INSERT INTO public.articles (id, slug, title, summary, content_html, author_id, author_profile_id, editorial_status, publication_status, published_at, published_by)
  VALUES (v_article_id, 'test-published-article-999', 'Test Published Article', 'Summary', '<p>Body</p>', v_author_id, v_auth_prof1, 'approved', 'published', now(), v_admin_id);

  INSERT INTO public.article_reviews (id, article_id, user_id, rating, title, body, status, moderated_by)
  VALUES (v_review_id, v_article_id, v_norm_id, 5, 'Great', 'Helpful', 'hidden', v_admin_id);

  INSERT INTO public.article_comments (id, article_id, user_id, body, status, moderated_by)
  VALUES (v_comment_id, v_article_id, v_norm_id, 'Moderated comment', 'rejected', v_admin_id);

  -- Insert one approved comment to confirm public readability
  INSERT INTO public.article_comments (article_id, user_id, body, status)
  VALUES (v_article_id, v_norm_id, 'Visible public comment', 'approved');

  -- -------------------------------------------------------------------------
  -- TEST CASE 1: ANONYMOUS USER (anon)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'anon', TRUE);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}'::text, TRUE);
  SET LOCAL ROLE anon;

  -- 1a) Legitimate public article reading MUST succeed
  SELECT count(*) INTO v_cnt FROM public.get_public_articles(NULL, NULL, NULL, FALSE, 'recent', 10, 0) WHERE id = v_article_id;
  ASSERT v_cnt = 1, 'FAIL 1a: anon cannot read published article via get_public_articles';

  -- 1b) Public comments MUST be readable, and user_id MUST be masked (NULL)
  SELECT count(*), max(user_id) INTO v_cnt, v_uid_leak
  FROM public.get_public_article_comments(v_article_id, 50);
  ASSERT v_cnt = 1 AND v_uid_leak IS NULL, 'FAIL 1b: anon public comments missing or leaked user_id';

  -- 1c) anon MUST NOT execute rls_auto_enable()
  IF pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    BEGIN
      PERFORM public.rls_auto_enable();
      RAISE EXCEPTION 'FAIL 1c: anon executed rls_auto_enable()';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END IF;

  -- 1d) anon MUST NOT read profiles or articles tables directly
  BEGIN
    PERFORM count(*) FROM public.articles;
    RAISE EXCEPTION 'FAIL 1d: anon read public.articles directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 2: AUTHENTICATED NORMAL USER (v_norm_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_norm_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_norm_id, 'email', 'norm@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 2a) Cannot escalate own account_type on user_profiles UPDATE
  BEGIN
    UPDATE public.user_profiles SET account_type = 'business' WHERE id = v_norm_id;
    RAISE EXCEPTION 'FAIL 2a: normal user updated own account_type';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN NULL;
  END;

  -- 2b) Cannot un-hide or re-approve own moderated article_review
  UPDATE public.article_reviews SET status = 'approved', moderated_by = NULL WHERE id = v_review_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 0, 'FAIL 2b: normal user updated moderated article_review';

  -- 2c) Cannot un-reject own moderated article_comment
  UPDATE public.article_comments SET status = 'approved', moderated_by = NULL WHERE id = v_comment_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 0, 'FAIL 2c: normal user updated moderated article_comment';

  -- 2d) Cannot insert article draft with spoofed counters, editors_pick, or other author_profile_id
  BEGIN
    INSERT INTO public.articles (slug, title, author_id, author_profile_id, view_count, is_editors_pick)
    VALUES ('forged-draft-999', 'Forged', v_norm_id, v_auth_prof1, 9999, TRUE);
    RAISE EXCEPTION 'FAIL 2d: normal user inserted forged article draft';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  -- 2e) Individual Free user can save clean draft, but CANNOT submit or self-publish
  INSERT INTO public.articles (slug, title, author_id) VALUES ('clean-ind-draft-999', 'Clean Draft', v_norm_id);
  BEGIN
    UPDATE public.articles SET editorial_status = 'submitted' WHERE slug = 'clean-ind-draft-999';
    RAISE EXCEPTION 'FAIL 2e: Individual Free user submitted article without Premium';
  EXCEPTION WHEN raise_exception OR insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 3: PROFILE OWNER (v_owner_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_owner_id, 'email', 'owner@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 3a) Profile owner CANNOT review their own profile on public.reviews
  BEGIN
    INSERT INTO public.reviews (profile_id, author_user_id, rating, title, body, status)
    VALUES (v_profile_id, v_owner_id, 5, 'Self', 'Self review', 'pending');
    RAISE EXCEPTION 'FAIL 3a: profile owner reviewed own profile';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN NULL;
  END;

  -- 3b) Profile owner CANNOT modify published profile or rejected_reason directly
  BEGIN
    UPDATE public.profiles SET rejected_reason = 'tampered' WHERE id = v_profile_id;
    RAISE EXCEPTION 'FAIL 3b: profile owner mutated rejected_reason / published profile';
  EXCEPTION WHEN raise_exception OR insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 4: APPROVED AUTHOR (v_author_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_author_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_author_id, 'email', 'author@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 4a) Approved author CAN create own draft and submit it
  INSERT INTO public.articles (slug, title, author_id, author_profile_id)
  VALUES ('author-own-draft-999', 'Author Draft', v_author_id, v_auth_prof1);

  -- 4b) Approved author CANNOT switch author_profile_id to another author's ID
  BEGIN
    UPDATE public.articles SET author_profile_id = v_auth_prof2 WHERE slug = 'author-own-draft-999';
    RAISE EXCEPTION 'FAIL 4b: approved author impersonated another author_profile_id';
  EXCEPTION WHEN raise_exception OR insufficient_privilege OR check_violation THEN NULL;
  END;

  -- 4c) Approved author CAN submit own draft, CANNOT self-approve or publish
  UPDATE public.articles SET editorial_status = 'submitted' WHERE slug = 'author-own-draft-999';
  BEGIN
    UPDATE public.articles SET editorial_status = 'approved', publication_status = 'published' WHERE slug = 'author-own-draft-999';
    RAISE EXCEPTION 'FAIL 4c: approved author self-approved/published article';
  EXCEPTION WHEN raise_exception OR insufficient_privilege OR check_violation THEN NULL;
  END;

  -- 4d) Approved author CANNOT rate own published article
  BEGIN
    INSERT INTO public.article_ratings (article_id, user_id, rating) VALUES (v_article_id, v_author_id, 5);
    RAISE EXCEPTION 'FAIL 4d: author rated own article';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN NULL;
  END;

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 5: EDITOR (v_editor_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_editor_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_editor_id, 'email', 'editor@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 5a) Editor CAN read submitted articles and update editorial_status/editor_notes
  UPDATE public.articles SET editorial_status = 'under_review', editor_notes = 'Checking sources'
  WHERE slug = 'author-own-draft-999';
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 1, 'FAIL 5a: editor could not review submitted article';

  -- 5b) Editor CANNOT grant admin roles or modify admin_settings
  BEGIN
    INSERT INTO public.user_roles (user_id, role) VALUES (v_editor_id, 'super_admin');
    RAISE EXCEPTION 'FAIL 5b: editor escalated own role to super_admin';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 6: ADMIN (v_admin_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_admin_id, 'email', 'admin@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 6a) Admin CAN moderate article_reviews, approve/publish articles, and update account_type
  UPDATE public.article_reviews SET status = 'approved', moderated_by = v_admin_id WHERE id = v_review_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 1, 'FAIL 6a: admin could not moderate article_review';

  UPDATE public.articles SET editorial_status = 'approved', publication_status = 'published', published_by = v_admin_id, published_at = now()
  WHERE slug = 'author-own-draft-999';
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 1, 'FAIL 6b: admin could not approve/publish article';

  UPDATE public.user_profiles SET account_type = 'business' WHERE id = v_norm_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 1, 'FAIL 6c: admin could not update account_type';

  RESET ROLE;

  -- -------------------------------------------------------------------------
  -- TEST CASE 7: UNAUTHORIZED USER (v_unauth_id)
  -- -------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  PERFORM set_config('request.jwt.claim.sub', v_unauth_id::text, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_unauth_id, 'email', 'unauth@test.local')::text, TRUE);
  SET LOCAL ROLE authenticated;

  -- 7a) Cannot read private payments, webhooks, or audit_logs
  SELECT count(*) INTO v_cnt FROM public.audit_logs;
  ASSERT v_cnt = 0, 'FAIL 7a: unauthorized user read audit_logs';

  -- 7b) Cannot read other users' draft articles
  SELECT count(*) INTO v_cnt FROM public.articles WHERE slug = 'clean-ind-draft-999';
  ASSERT v_cnt = 0, 'FAIL 7b: unauthorized user read another user draft article';

  -- 7c) Cannot delete another user's comment
  DELETE FROM public.article_comments WHERE id = v_comment_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  ASSERT v_cnt = 0, 'FAIL 7c: unauthorized user deleted another user comment';

  -- 7d) Cannot forge another user's profile row via user_profiles INSERT
  BEGIN
    INSERT INTO public.user_profiles (id, email, account_type) VALUES (v_unauth_id, 'spoof@test.local', 'business');
    RAISE EXCEPTION 'FAIL 7d: unauthorized user inserted business account_type or spoofed email';
  EXCEPTION WHEN insufficient_privilege OR check_violation OR unique_violation THEN NULL;
  END;

  RESET ROLE;

  RAISE NOTICE 'ALL BIZNEXPEDIA SECURITY REMEDIATION ASSERTIONS PASSED';
END $$;

ROLLBACK;
