-- =============================================================================
-- BizNexpedia Production Security & Performance Remediation Migration
-- File: supabase/migrations/202612250002_security_remediation.sql
--
-- Target: Project kgqkvetdhtvlkvktdind (PostgreSQL 17.12, ap-south-1)
-- Mode:   Forward-only, non-destructive, idempotent wherever practical.
--         Preserves all existing IND, BIZ, BRD, ORG, INS, and DOC categories,
--         all existing profiles, articles, subscriptions, auth, and admin flows.
--
-- Remediations included:
--   1. Revoke EXECUTE on public.rls_auto_enable() from PUBLIC, anon, authenticated.
--   2. Audit & preserve intentional public read SECURITY DEFINER RPC grants while
--      masking user_id UUIDs in get_public_article_reviews/comments unless self/admin.
--   3. Prevent unauthorized moderation bypass or self-unhiding on article_reviews
--      and article_comments; enforce pre_moderated mode & parent/rating integrity;
--      block self-reviews on public.reviews.
--   4. Harden public.articles INSERT and UPDATE (author_profile_id ownership,
--      counter/scheduling/editor_notes/rejected_reason immutability for non-staff).
--   5. Harden public.user_profiles INSERT/UPDATE so non-admins cannot set or
--      modify privileged account_type, is_active, or email metadata.
--   6. Harden public.profiles INSERT/UPDATE, profile_field_values category binding,
--      author_applications moderation columns, and Storage object policies
--      (payment-proof immutability, article-media delete guard, listing scope).
--   7. Consolidate multiple permissive SELECT policies across 12 tables (preserving
--      exact effective access) and fix unwrapped InitPlan helper call.
--   8. Add covering indexes for all 24 unindexed foreign keys.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. REVOKE UNNECESSARY EXECUTE ON PLATFORM HELPER public.rls_auto_enable()
--    Addresses Supabase Lint 0028 / 0029 for public.rls_auto_enable().
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. HARDEN PUBLIC ENGAGEMENT RPCs (Mask internal auth.users.id UUIDs)
--    Preserves public readability and exact return signatures for the frontend,
--    while returning user_id ONLY to the row owner (auth.uid()) or admins.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_article_reviews(
  p_article_id UUID,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  article_id UUID,
  user_id UUID,
  rating SMALLINT,
  title TEXT,
  body TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  reviewer_name TEXT,
  reviewer_avatar TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id,
    r.article_id,
    CASE
      WHEN (SELECT auth.uid()) = r.user_id OR (SELECT public.is_admin()) THEN r.user_id
      ELSE NULL::UUID
    END AS user_id,
    r.rating,
    r.title,
    r.body,
    r.status,
    r.created_at,
    r.updated_at,
    COALESCE(NULLIF(up.full_name, ''), 'BizNexpedia Member') AS reviewer_name,
    up.avatar_url AS reviewer_avatar
  FROM public.article_reviews r
  LEFT JOIN public.user_profiles up ON up.id = r.user_id
  WHERE r.article_id = p_article_id
    AND r.status = 'approved'
    AND public.is_published_article(p_article_id)
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.get_public_article_reviews(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_reviews(UUID, INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_article_comments(
  p_article_id UUID,
  p_limit INTEGER DEFAULT 200
)
RETURNS TABLE (
  id UUID,
  article_id UUID,
  user_id UUID,
  parent_id UUID,
  body TEXT,
  status TEXT,
  is_deleted BOOLEAN,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  author_name TEXT,
  author_avatar TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.id,
    c.article_id,
    CASE
      WHEN (SELECT auth.uid()) = c.user_id OR (SELECT public.is_admin()) THEN c.user_id
      ELSE NULL::UUID
    END AS user_id,
    c.parent_id,
    c.body,
    c.status,
    c.is_deleted,
    c.edited_at,
    c.created_at,
    COALESCE(NULLIF(up.full_name, ''), 'BizNexpedia Reader') AS author_name,
    up.avatar_url AS author_avatar
  FROM public.article_comments c
  LEFT JOIN public.user_profiles up ON up.id = c.user_id
  WHERE c.article_id = p_article_id
    AND c.status = 'approved'
    AND c.is_deleted = FALSE
    AND public.is_published_article(p_article_id)
  ORDER BY c.created_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 300);
$$;

REVOKE ALL ON FUNCTION public.get_public_article_comments(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_comments(UUID, INTEGER) TO anon, authenticated, service_role;

-- Re-verify intentional least-privilege ACLs on all existing SECURITY DEFINER RPCs
-- Public discovery & boolean RLS helpers (anon, authenticated, service_role)
REVOKE ALL ON FUNCTION public.get_published_category_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_category_counts() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_profile_by_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile_by_slug(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_reviews(UUID, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_reviews(UUID, INTEGER, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_articles(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_articles(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_article_by_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_by_slug(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_popular_article_authors(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_popular_article_authors(INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_author_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_author_profile(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_articles_by_author(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_articles_by_author(TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_published_profile(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_published_profile(UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_published_article(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_published_article(UUID) TO anon, authenticated, service_role;

-- Authenticated RLS / workflow helpers (no anon access)
REVOKE ALL ON FUNCTION public.has_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(public.app_role) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_editorial_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_editorial_staff() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_approved_article_author() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_article_author() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_author_articles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_author_articles() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_submit_articles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_submit_articles() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_article_upload_entitlement() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_article_upload_entitlement() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_profile(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.submit_profile(UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. ARTICLE REVIEWS, ARTICLE COMMENTS & PROFILE REVIEWS HARDENING
--    Fixes:
--      a) Direct PostgREST INSERT bypassing pre_moderated mode
--      b) Owners self-approving or un-hiding moderated/rejected rows via UPDATE
--      c) Cross-article parent_id injection / forged rating_id links
--      d) Profile owners self-reviewing their own profile on public.reviews
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_valid_article_engagement_initial_status(
  p_kind TEXT,
  p_status TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_status = 'pending' THEN TRUE
    WHEN p_status = 'approved' THEN COALESCE(
      (
        SELECT COALESCE(
          s.setting_value ->> (
            CASE WHEN p_kind = 'review' THEN 'review_moderation_mode' ELSE 'comment_moderation_mode' END
          ),
          'immediate'
        ) <> 'pre_moderated'
        FROM public.admin_settings s
        WHERE s.setting_key = 'article_module_config'
        LIMIT 1
      ),
      TRUE
    )
    ELSE FALSE
  END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_article_engagement_initial_status(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_article_engagement_initial_status(TEXT, TEXT) TO authenticated, service_role;

-- SECURITY INVOKER update guards so CURRENT_USER reflects actual caller role
CREATE OR REPLACE FUNCTION public.guard_article_review_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.moderated_by IS NOT NULL OR OLD.status IN ('hidden', 'rejected') THEN
    RAISE EXCEPTION 'Moderated reviews cannot be modified by the author' USING ERRCODE = '42501';
  END IF;

  IF NEW.article_id IS DISTINCT FROM OLD.article_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.rating_id IS DISTINCT FROM OLD.rating_id THEN
    RAISE EXCEPTION 'Unauthorized modification of review ownership or target' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.moderated_by IS DISTINCT FROM OLD.moderated_by
     OR NEW.moderation_note IS DISTINCT FROM OLD.moderation_note THEN
    RAISE EXCEPTION 'Only administrators can change review moderation fields' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_article_review_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_article_review_mutation ON public.article_reviews;
CREATE TRIGGER trg_guard_article_review_mutation
  BEFORE UPDATE ON public.article_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_article_review_mutation();

CREATE OR REPLACE FUNCTION public.guard_article_comment_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.moderated_by IS NOT NULL OR OLD.status IN ('hidden', 'rejected') THEN
    RAISE EXCEPTION 'Moderated comments cannot be modified by the author' USING ERRCODE = '42501';
  END IF;

  IF OLD.is_deleted = TRUE AND NEW.is_deleted = FALSE THEN
    RAISE EXCEPTION 'Deleted comments cannot be restored by the author' USING ERRCODE = '42501';
  END IF;

  IF NEW.article_id IS DISTINCT FROM OLD.article_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'Unauthorized modification of comment ownership or parent thread' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.moderated_by IS DISTINCT FROM OLD.moderated_by
     OR NEW.moderation_note IS DISTINCT FROM OLD.moderation_note THEN
    RAISE EXCEPTION 'Only administrators can change comment moderation fields' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_article_comment_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_article_comment_mutation ON public.article_comments;
CREATE TRIGGER trg_guard_article_comment_mutation
  BEFORE UPDATE ON public.article_comments
  FOR EACH ROW EXECUTE FUNCTION public.guard_article_comment_mutation();

-- Replace article_reviews INSERT / UPDATE policies
DROP POLICY IF EXISTS "Users submit review on published article" ON public.article_reviews;
CREATE POLICY "Users submit review on published article"
  ON public.article_reviews FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND moderated_by IS NULL
    AND pg_catalog.btrim(moderation_note) = ''
    AND (SELECT public.is_valid_article_engagement_initial_status('review', status))
    AND (SELECT public.is_published_article(article_id))
    AND (
      rating_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.article_ratings ar
        WHERE ar.id = rating_id
          AND ar.article_id = public.article_reviews.article_id
          AND ar.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Owners edit own review or admins moderate" ON public.article_reviews;
CREATE POLICY "Owners edit own review or admins moderate"
  ON public.article_reviews FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (
      user_id = (SELECT auth.uid())
      AND moderated_by IS NULL
      AND status NOT IN ('hidden', 'rejected')
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      user_id = (SELECT auth.uid())
      AND moderated_by IS NULL
      AND pg_catalog.btrim(moderation_note) = ''
      AND status IN ('pending', 'approved')
    )
  );

-- Replace article_comments INSERT / UPDATE policies
DROP POLICY IF EXISTS "Users insert comment on published article" ON public.article_comments;
CREATE POLICY "Users insert comment on published article"
  ON public.article_comments FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND moderated_by IS NULL
    AND pg_catalog.btrim(moderation_note) = ''
    AND is_deleted = FALSE
    AND (SELECT public.is_valid_article_engagement_initial_status('comment', status))
    AND (SELECT public.is_published_article(article_id))
    AND (
      parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.article_comments pc
        WHERE pc.id = parent_id
          AND pc.article_id = public.article_comments.article_id
          AND pc.status = 'approved'
          AND pc.is_deleted = FALSE
      )
    )
  );

DROP POLICY IF EXISTS "Owners update own comment or admins moderate" ON public.article_comments;
CREATE POLICY "Owners update own comment or admins moderate"
  ON public.article_comments FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (
      user_id = (SELECT auth.uid())
      AND moderated_by IS NULL
      AND status NOT IN ('hidden', 'rejected')
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      user_id = (SELECT auth.uid())
      AND moderated_by IS NULL
      AND pg_catalog.btrim(moderation_note) = ''
      AND status IN ('pending', 'approved')
    )
  );

-- Prevent profile owners from reviewing their own directory profile on public.reviews
CREATE OR REPLACE FUNCTION public.prevent_self_profile_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.profile_id
      AND p.owner_user_id = NEW.author_user_id
  ) THEN
    RAISE EXCEPTION 'Profile owners cannot review their own profile' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_self_profile_review() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_self_profile_review ON public.reviews;
CREATE TRIGGER trg_prevent_self_profile_review
  BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_profile_review();

-- -----------------------------------------------------------------------------
-- 4 & 5. ARTICLES INSERT, UPDATE, APPROVAL & author_profile_id AUTHORIZATION
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_article_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_editorial_staff() THEN
    RETURN NEW;
  END IF;

  IF NEW.author_id IS DISTINCT FROM OLD.author_id THEN
    RAISE EXCEPTION 'Unauthorized modification of author_id';
  END IF;

  IF NEW.author_profile_id IS DISTINCT FROM OLD.author_profile_id
     AND NEW.author_profile_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.article_authors aa
       WHERE aa.id = NEW.author_profile_id
         AND aa.user_id = OLD.author_id
     ) THEN
    RAISE EXCEPTION 'Unauthorized modification of author_profile_id';
  END IF;

  IF NEW.publication_status IS DISTINCT FROM OLD.publication_status THEN
    RAISE EXCEPTION 'Only administrators can change publication_status';
  END IF;

  IF NEW.editorial_status IS DISTINCT FROM OLD.editorial_status
     AND NEW.editorial_status NOT IN ('draft'::public.editorial_status_type, 'submitted'::public.editorial_status_type) THEN
    RAISE EXCEPTION 'Authors cannot self-approve or reject articles';
  END IF;

  IF NEW.editorial_status = 'submitted'::public.editorial_status_type
     AND OLD.editorial_status IS DISTINCT FROM 'submitted'::public.editorial_status_type
     AND NOT public.can_submit_articles() THEN
    RAISE EXCEPTION 'Individual Free accounts cannot submit articles for review without an active Premium plan';
  END IF;

  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured
     OR NEW.featured_rank IS DISTINCT FROM OLD.featured_rank
     OR NEW.is_editors_pick IS DISTINCT FROM OLD.is_editors_pick THEN
    RAISE EXCEPTION 'Unauthorized modification of featured or editors pick settings';
  END IF;

  IF NEW.is_scheduled IS DISTINCT FROM OLD.is_scheduled
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for THEN
    RAISE EXCEPTION 'Only administrators can schedule article publication';
  END IF;

  IF NEW.published_at IS DISTINCT FROM OLD.published_at
     OR NEW.published_by IS DISTINCT FROM OLD.published_by
     OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
     OR NEW.editor_notes IS DISTINCT FROM OLD.editor_notes THEN
    RAISE EXCEPTION 'Unauthorized modification of publication or editorial metadata';
  END IF;

  IF NEW.view_count IS DISTINCT FROM OLD.view_count
     OR NEW.rating_count IS DISTINCT FROM OLD.rating_count
     OR NEW.rating_average IS DISTINCT FROM OLD.rating_average
     OR NEW.review_count IS DISTINCT FROM OLD.review_count
     OR NEW.comment_count IS DISTINCT FROM OLD.comment_count THEN
    RAISE EXCEPTION 'Unauthorized modification of aggregate counters';
  END IF;

  IF OLD.editorial_status NOT IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type) THEN
    RAISE EXCEPTION 'Article cannot be edited in current editorial status: %', OLD.editorial_status;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_article_privileged_columns() FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS "Authorized authors create article drafts" ON public.articles;
CREATE POLICY "Authorized authors create article drafts"
  ON public.articles FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR (
      (SELECT public.can_author_articles())
      AND author_id = (SELECT auth.uid())
      AND (
        author_profile_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.article_authors aa
          WHERE aa.id = author_profile_id
            AND aa.user_id = (SELECT auth.uid())
        )
      )
      AND editorial_status = 'draft'::public.editorial_status_type
      AND publication_status = 'unpublished'::public.publication_status_type
      AND is_featured = FALSE
      AND featured_rank IS NULL
      AND is_editors_pick = FALSE
      AND is_scheduled = FALSE
      AND scheduled_for IS NULL
      AND published_at IS NULL
      AND published_by IS NULL
      AND rejected_reason IS NULL
      AND pg_catalog.btrim(editor_notes) = ''
      AND view_count = 0
      AND rating_average = 0.00
      AND rating_count = 0
      AND review_count = 0
      AND comment_count = 0
      AND deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Authors update own editable articles or staff updates" ON public.articles;
CREATE POLICY "Authors update own editable articles or staff updates"
  ON public.articles FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR (
      (SELECT public.can_author_articles())
      AND author_id = (SELECT auth.uid())
      AND editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  )
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR (
      (SELECT public.can_author_articles())
      AND author_id = (SELECT auth.uid())
      AND (
        author_profile_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.article_authors aa
          WHERE aa.id = author_profile_id
            AND aa.user_id = (SELECT auth.uid())
        )
      )
      AND (
        editorial_status = 'draft'::public.editorial_status_type
        OR (
          editorial_status = 'submitted'::public.editorial_status_type
          AND (SELECT public.can_submit_articles())
        )
      )
      AND publication_status = 'unpublished'::public.publication_status_type
      AND is_featured = FALSE
      AND featured_rank IS NULL
      AND is_editors_pick = FALSE
      AND is_scheduled = FALSE
      AND scheduled_for IS NULL
      AND published_at IS NULL
      AND published_by IS NULL
    )
  );

-- -----------------------------------------------------------------------------
-- 6. HARDEN user_profiles INSERT & PRIVILEGED account_type PROTECTION
--    Preserves signup flow (handle_new_auth_user + service_role ensureUserProfile)
--    while preventing direct authenticated clients from forging account_type,
--    is_active, or email on INSERT or UPDATE.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_user_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Unauthorized modification of user_profiles.id' USING ERRCODE = '42501';
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Unauthorized modification of user_profiles.email' USING ERRCODE = '42501';
  END IF;
  IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
    RAISE EXCEPTION 'Only administrators or server workflows can change account_type' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    RAISE EXCEPTION 'Only administrators can change account active status' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_user_profile_privileged_columns() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_user_profile_privileged_columns ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_privileged_columns
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_privileged_columns();

DROP POLICY IF EXISTS "Users insert own profile row" ON public.user_profiles;
CREATE POLICY "Users insert own profile row"
  ON public.user_profiles FOR INSERT TO authenticated
  WITH CHECK (
    id = (SELECT auth.uid())
    AND account_type = 'individual'
    AND is_active = TRUE
    AND (
      NULLIF(pg_catalog.btrim(COALESCE((SELECT auth.jwt() ->> 'email'), '')), '') IS NULL
      OR pg_catalog.lower(email) = pg_catalog.lower((SELECT auth.jwt() ->> 'email'))
    )
  );

-- -----------------------------------------------------------------------------
-- 7. HARDEN PROFILES, AUTHOR APPLICATIONS & STORAGE OBJECT POLICIES
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.biznex_id IS DISTINCT FROM OLD.biznex_id THEN
    RAISE EXCEPTION 'Unauthorized modification of biznex_id';
  END IF;
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'Unauthorized modification of owner_user_id';
  END IF;
  IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN
    RAISE EXCEPTION 'Unauthorized modification of category_id';
  END IF;
  IF NEW.editorial_status IS DISTINCT FROM OLD.editorial_status THEN
    RAISE EXCEPTION 'Unauthorized modification of editorial_status';
  END IF;
  IF NEW.publication_status IS DISTINCT FROM OLD.publication_status THEN
    RAISE EXCEPTION 'Unauthorized modification of publication_status';
  END IF;
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
    RAISE EXCEPTION 'Unauthorized modification of payment_status';
  END IF;
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    RAISE EXCEPTION 'Unauthorized modification of verification_status';
  END IF;
  IF NEW.subscription_status IS DISTINCT FROM OLD.subscription_status THEN
    RAISE EXCEPTION 'Unauthorized modification of subscription_status';
  END IF;
  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured OR NEW.featured_rank IS DISTINCT FROM OLD.featured_rank THEN
    RAISE EXCEPTION 'Unauthorized modification of featured settings';
  END IF;
  IF NEW.published_at IS DISTINCT FROM OLD.published_at
     OR NEW.published_by IS DISTINCT FROM OLD.published_by
     OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
     OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason THEN
    RAISE EXCEPTION 'Unauthorized modification of publication or moderation metadata';
  END IF;
  IF NEW.view_count IS DISTINCT FROM OLD.view_count OR NEW.contact_click_count IS DISTINCT FROM OLD.contact_click_count THEN
    RAISE EXCEPTION 'Unauthorized modification of analytics counters';
  END IF;

  IF OLD.editorial_status NOT IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type) THEN
    RAISE EXCEPTION 'Profile cannot be edited in current editorial status: %', OLD.editorial_status;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_privileged_columns() FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS "Authenticated contributors create own draft profiles" ON public.profiles;
CREATE POLICY "Authenticated contributors create own draft profiles"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = owner_user_id
    AND editorial_status = 'draft'
    AND publication_status = 'unpublished'
    AND (
      payment_status = 'pending'
      OR (
        payment_status = 'not_required'
        AND EXISTS (
          SELECT 1 FROM public.categories c
          WHERE c.id = category_id
            AND c.is_active = TRUE
            AND c.is_paid_required = FALSE
        )
      )
    )
    AND verification_status = 'not_requested'
    AND subscription_status = 'not_applicable'
    AND is_featured = FALSE
    AND featured_rank IS NULL
    AND published_at IS NULL
    AND published_by IS NULL
    AND rejected_reason IS NULL
    AND suspended_reason IS NULL
    AND view_count = 0
    AND contact_click_count = 0
    AND deleted_at IS NULL
  );

-- Guard author_applications reviewer notes & decision columns from applicant tampering
CREATE OR REPLACE FUNCTION public.guard_author_application_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := pg_catalog.current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR CURRENT_USER IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.reviewer_notes IS DISTINCT FROM OLD.reviewer_notes
     OR NEW.more_info_request IS DISTINCT FROM OLD.more_info_request THEN
    RAISE EXCEPTION 'Only administrators can modify reviewer metadata on author applications' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_author_application_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_author_application_mutation ON public.author_applications;
CREATE TRIGGER trg_guard_author_application_mutation
  BEFORE UPDATE ON public.author_applications
  FOR EACH ROW EXECUTE FUNCTION public.guard_author_application_mutation();

-- Storage hardening:
-- 7a) Prevent overwriting uploaded payment-proof files referenced by subscription_requests
DROP POLICY IF EXISTS "Users update own verification-documents" ON storage.objects;
CREATE POLICY "Users update own verification-documents"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND NOT EXISTS (
      SELECT 1 FROM public.verification_documents vd
      WHERE vd.storage_bucket = 'verification-documents'
        AND vd.storage_path = name
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.subscription_requests sr
      WHERE sr.proof_storage_path = name
    )
  )
  WITH CHECK (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

-- 7b) Protect article-media from deletion once linked to non-editable / published articles
DROP POLICY IF EXISTS "Editorial staff manage article-media" ON storage.objects;
CREATE POLICY "Editorial staff manage article-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'article-media'
    AND (
      (SELECT public.is_editorial_staff())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND NOT EXISTS (
          SELECT 1
          FROM public.article_media am
          JOIN public.articles a ON a.id = am.article_id
          WHERE am.storage_bucket = 'article-media'
            AND am.storage_path = name
            AND am.is_deleted = FALSE
            AND a.deleted_at IS NULL
            AND (
              a.editorial_status NOT IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
              OR a.publication_status = 'published'::public.publication_status_type
            )
        )
      )
    )
  );

-- 7c) Scope storage.objects listing (SELECT) on public buckets so anon cannot
--     enumerate draft/unpublished/deleted profile or article object paths.
--     (Public bucket CDN URLs /object/public/... remain directly accessible.)
DROP POLICY IF EXISTS "Public read profile-media" ON storage.objects;
CREATE POLICY "Public read profile-media"
  ON storage.objects FOR SELECT TO public
  USING (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_editorial_staff())
      OR (
        (SELECT auth.uid()) IS NOT NULL
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      )
      OR EXISTS (
        SELECT 1
        FROM public.profile_media pm
        JOIN public.profiles p ON p.id = pm.profile_id
        WHERE pm.storage_bucket = 'profile-media'
          AND pm.storage_path = name
          AND p.publication_status = 'published'::public.publication_status_type
          AND p.deleted_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS "Public read article-media" ON storage.objects;
CREATE POLICY "Public read article-media"
  ON storage.objects FOR SELECT TO public
  USING (
    bucket_id = 'article-media'
    AND (
      (SELECT public.is_editorial_staff())
      OR (
        (SELECT auth.uid()) IS NOT NULL
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      )
      OR EXISTS (
        SELECT 1
        FROM public.article_media am
        JOIN public.articles a ON a.id = am.article_id
        WHERE am.storage_bucket = 'article-media'
          AND am.storage_path = name
          AND am.is_deleted = FALSE
          AND a.publication_status = 'published'::public.publication_status_type
          AND a.deleted_at IS NULL
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 8. CONSOLIDATE MULTIPLE PERMISSIVE SELECT POLICIES (12 TABLES) & INITPLAN FIX
--    Splits FOR ALL write policies into explicit INSERT / UPDATE / DELETE so
--    effective permissions remain identical while removing duplicate SELECT scans.
-- -----------------------------------------------------------------------------

-- 8.1 admin_settings
DROP POLICY IF EXISTS "Admins manage settings" ON public.admin_settings;
CREATE POLICY "Admins insert settings"
  ON public.admin_settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins update settings"
  ON public.admin_settings FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins delete settings"
  ON public.admin_settings FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- 8.2 user_roles
DROP POLICY IF EXISTS "Only super_admin manages roles" ON public.user_roles;
CREATE POLICY "Super_admin inserts roles"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role('super_admin')));
CREATE POLICY "Super_admin updates roles"
  ON public.user_roles FOR UPDATE TO authenticated
  USING ((SELECT public.has_role('super_admin')))
  WITH CHECK ((SELECT public.has_role('super_admin')));
CREATE POLICY "Super_admin deletes roles"
  ON public.user_roles FOR DELETE TO authenticated
  USING ((SELECT public.has_role('super_admin')));

-- 8.3 categories
DROP POLICY IF EXISTS "Admins manage categories" ON public.categories;
CREATE POLICY "Admins insert categories"
  ON public.categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins update categories"
  ON public.categories FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins delete categories"
  ON public.categories FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- 8.4 category_fields
DROP POLICY IF EXISTS "Admins manage category fields" ON public.category_fields;
CREATE POLICY "Admins insert category fields"
  ON public.category_fields FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins update category fields"
  ON public.category_fields FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins delete category fields"
  ON public.category_fields FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- 8.5 profile_field_values (also enforces deleted_at IS NULL and field belongs to profile category)
DROP POLICY IF EXISTS "Owners manage field values on editable profiles" ON public.profile_field_values;
CREATE POLICY "Owners insert field values on editable profiles"
  ON public.profile_field_values FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
            AND EXISTS (
              SELECT 1 FROM public.category_fields cf
              WHERE cf.id = field_id AND cf.category_id = p.category_id
            )
          )
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners update field values on editable profiles"
  ON public.profile_field_values FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
          )
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
            AND EXISTS (
              SELECT 1 FROM public.category_fields cf
              WHERE cf.id = field_id AND cf.category_id = p.category_id
            )
          )
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners delete field values on editable profiles"
  ON public.profile_field_values FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
          )
          OR (SELECT public.is_admin())
        )
    )
  );

-- 8.6 profile_sections
DROP POLICY IF EXISTS "Owners manage sections on editable profiles" ON public.profile_sections;
CREATE POLICY "Owners insert sections on editable profiles"
  ON public.profile_sections FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners update sections on editable profiles"
  ON public.profile_sections FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners delete sections on editable profiles"
  ON public.profile_sections FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  );

-- 8.7 profile_media
DROP POLICY IF EXISTS "Owners manage media on editable profiles" ON public.profile_media;
CREATE POLICY "Owners insert media on editable profiles"
  ON public.profile_media FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND uploaded_by = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.deleted_at IS NULL
          )
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners update media on editable profiles"
  ON public.profile_media FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (
            p.owner_user_id = (SELECT auth.uid())
            AND uploaded_by = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.deleted_at IS NULL
          )
          OR (SELECT public.is_admin())
        )
    )
  );
CREATE POLICY "Owners delete media on editable profiles"
  ON public.profile_media FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested') AND p.deleted_at IS NULL)
          OR (SELECT public.is_admin())
        )
    )
  );

-- 8.8 article_categories
DROP POLICY IF EXISTS "Admins manage article categories" ON public.article_categories;
CREATE POLICY "Admins insert article categories"
  ON public.article_categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins update article categories"
  ON public.article_categories FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins delete article categories"
  ON public.article_categories FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- 8.9 article_tags
DROP POLICY IF EXISTS "Editorial staff manage article tags" ON public.article_tags;
CREATE POLICY "Editorial staff insert article tags"
  ON public.article_tags FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_editorial_staff()));
CREATE POLICY "Editorial staff update article tags"
  ON public.article_tags FOR UPDATE TO authenticated
  USING ((SELECT public.is_editorial_staff()))
  WITH CHECK ((SELECT public.is_editorial_staff()));
CREATE POLICY "Editorial staff delete article tags"
  ON public.article_tags FOR DELETE TO authenticated
  USING ((SELECT public.is_editorial_staff()));

-- 8.10 article_authors
DROP POLICY IF EXISTS "Admins manage article authors" ON public.article_authors;
CREATE POLICY "Admins insert article authors"
  ON public.article_authors FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins update article authors"
  ON public.article_authors FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins delete article authors"
  ON public.article_authors FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- 8.11 article_tag_relations
DROP POLICY IF EXISTS "Authorized authors manage article tag relations" ON public.article_tag_relations;
CREATE POLICY "Authorized authors insert article tag relations"
  ON public.article_tag_relations FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  );
CREATE POLICY "Authorized authors update article tag relations"
  ON public.article_tag_relations FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  )
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  );
CREATE POLICY "Authorized authors delete article tag relations"
  ON public.article_tag_relations FOR DELETE TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  );

-- 8.12 profile_edit_requests (consolidates 2 SELECT policies + wraps is_editorial_staff() for InitPlan)
DROP POLICY IF EXISTS "Contributors read own profile edit requests" ON public.profile_edit_requests;
DROP POLICY IF EXISTS "Editorial staff read all profile edit requests" ON public.profile_edit_requests;
CREATE POLICY "Contributors or editorial staff read profile edit requests"
  ON public.profile_edit_requests FOR SELECT TO authenticated
  USING (
    contributor_id = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

-- -----------------------------------------------------------------------------
-- 9. COVERING INDEXES FOR ALL 24 UNINDEXED FOREIGN KEYS (Lint 0001)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_article_authors_approved_by
  ON public.article_authors(approved_by);
CREATE INDEX IF NOT EXISTS idx_article_comment_reports_reporter_user_id
  ON public.article_comment_reports(reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_article_comment_reports_reviewed_by
  ON public.article_comment_reports(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_article_comments_moderated_by
  ON public.article_comments(moderated_by);
CREATE INDEX IF NOT EXISTS idx_article_comments_user_id
  ON public.article_comments(user_id);
CREATE INDEX IF NOT EXISTS idx_article_events_actor_id
  ON public.article_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_article_ratings_user_id
  ON public.article_ratings(user_id);
CREATE INDEX IF NOT EXISTS idx_article_reports_reporter_user_id
  ON public.article_reports(reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_article_reports_reviewed_by
  ON public.article_reports(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_article_reviews_moderated_by
  ON public.article_reviews(moderated_by);
CREATE INDEX IF NOT EXISTS idx_article_reviews_rating_id
  ON public.article_reviews(rating_id);
CREATE INDEX IF NOT EXISTS idx_article_reviews_user_id
  ON public.article_reviews(user_id);
CREATE INDEX IF NOT EXISTS idx_article_revisions_created_by
  ON public.article_revisions(created_by);
CREATE INDEX IF NOT EXISTS idx_article_subscriptions_granted_by
  ON public.article_subscriptions(granted_by);
CREATE INDEX IF NOT EXISTS idx_article_subscriptions_revoked_by
  ON public.article_subscriptions(revoked_by);
CREATE INDEX IF NOT EXISTS idx_articles_author_profile_id
  ON public.articles(author_profile_id);
CREATE INDEX IF NOT EXISTS idx_articles_published_by
  ON public.articles(published_by);
CREATE INDEX IF NOT EXISTS idx_articles_subcategory_id
  ON public.articles(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_author_applications_reviewer_id
  ON public.author_applications(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_reapproved_by
  ON public.profile_edit_requests(reapproved_by);
CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_reviewed_by
  ON public.profile_edit_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_revision_id
  ON public.profile_edit_requests(revision_id);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_granted_subscription_id
  ON public.subscription_requests(granted_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_reviewed_by
  ON public.subscription_requests(reviewed_by);
