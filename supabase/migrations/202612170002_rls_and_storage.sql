-- =============================================================================
-- BizNexpedia Row Level Security (RLS), Privilege Guards & Storage Buckets
-- File: 202612170002_rls_and_storage.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ROLE HELPER FUNCTIONS (SECURITY DEFINER, strictly bound to auth.uid())
--    No arbitrary user_id parameter -> prevents PostgREST RPC user enumeration.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_role(p_role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid()) AND role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid()) AND role IN ('admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_editorial_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid()) AND role IN ('editor', 'admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_published_profile(p_profile_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_profile_id
      AND publication_status = 'published'
      AND deleted_at IS NULL
  );
$$;

REVOKE EXECUTE ON FUNCTION public.has_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(public.app_role) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.is_editorial_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_editorial_staff() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.is_published_profile(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_published_profile(UUID) TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. PRIVILEGED COLUMN GUARD TRIGGER ON PROFILES
--    Prevents non-admin client calls from mutating status/featured/metric cols.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role TEXT := current_setting('request.jwt.claim.role', TRUE);
BEGIN
  IF v_jwt_role = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.biznex_id IS DISTINCT FROM OLD.biznex_id THEN
    RAISE EXCEPTION 'Unauthorized modification of biznex_id';
  END IF;
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'Unauthorized modification of owner_user_id';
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
  IF NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.published_by IS DISTINCT FROM OLD.published_by THEN
    RAISE EXCEPTION 'Unauthorized modification of publication metadata';
  END IF;
  IF NEW.view_count IS DISTINCT FROM OLD.view_count OR NEW.contact_click_count IS DISTINCT FROM OLD.contact_click_count THEN
    RAISE EXCEPTION 'Unauthorized modification of analytics counters';
  END IF;

  -- Contributors can only edit profile content when in draft or changes_requested
  IF OLD.editorial_status NOT IN ('draft', 'changes_requested') THEN
    RAISE EXCEPTION 'Profile cannot be edited in current editorial status: %', OLD.editorial_status;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_privileged_columns();

REVOKE ALL ON FUNCTION public.guard_profile_privileged_columns() FROM PUBLIC, anon, authenticated, service_role;

-- Append-only enforcement on audit_logs (permits FK ON DELETE SET NULL on actor_id only)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.actor_id IS NOT NULL
     AND NEW.actor_id IS NULL
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.actor_role IS NOT DISTINCT FROM OLD.actor_role
     AND NEW.action IS NOT DISTINCT FROM OLD.action
     AND NEW.entity_type IS NOT DISTINCT FROM OLD.entity_type
     AND NEW.entity_id IS NOT DISTINCT FROM OLD.entity_id
     AND NEW.details_json IS NOT DISTINCT FROM OLD.details_json
     AND NEW.ip_address IS NOT DISTINCT FROM OLD.ip_address
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'audit_logs table is append-only; % is not permitted', TG_OP;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- -----------------------------------------------------------------------------
-- 3. ENABLE ROW LEVEL SECURITY ON ALL 23 TABLES
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_field_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_profile_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4. RLS POLICIES (Split anon vs authenticated; InitPlan via (SELECT ...))
-- -----------------------------------------------------------------------------

-- user_profiles
CREATE POLICY "Users view own profile or admins view all"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT public.is_admin()));

CREATE POLICY "Users update own profile"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- user_roles
CREATE POLICY "Users view own roles or admins view all"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()));

CREATE POLICY "Only super_admin manages roles"
  ON public.user_roles FOR ALL
  TO authenticated
  USING ((SELECT public.has_role('super_admin')))
  WITH CHECK ((SELECT public.has_role('super_admin')));

-- categories & category_fields
CREATE POLICY "Anon read active categories"
  ON public.categories FOR SELECT
  TO anon
  USING (is_active = TRUE);

CREATE POLICY "Authenticated read categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (is_active = TRUE OR (SELECT public.is_admin()));

CREATE POLICY "Admins manage categories"
  ON public.categories FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Anon read public category fields"
  ON public.category_fields FOR SELECT
  TO anon
  USING (is_public = TRUE);

CREATE POLICY "Authenticated read category fields"
  ON public.category_fields FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "Admins manage category fields"
  ON public.category_fields FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- profiles: direct table SELECT restricted strictly to owners and editorial staff.
-- Public visitors (both anon and signed-in contributors) read via public.public_profiles view.
CREATE POLICY "Authenticated read accessible profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

CREATE POLICY "Authenticated contributors create own draft profiles"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = owner_user_id
    AND editorial_status = 'draft'
    AND publication_status = 'unpublished'
    AND payment_status IN ('not_required', 'pending')
    AND verification_status = 'not_requested'
    AND subscription_status = 'not_applicable'
    AND is_featured = FALSE
    AND featured_rank IS NULL
    AND published_at IS NULL
    AND published_by IS NULL
    AND view_count = 0
    AND contact_click_count = 0
    AND deleted_at IS NULL
  );

CREATE POLICY "Owners or admins update profiles"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (owner_user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Admins soft delete profiles"
  ON public.profiles FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- profile_field_values
CREATE POLICY "Anon read published field values"
  ON public.profile_field_values FOR SELECT
  TO anon
  USING (
    (SELECT public.is_published_profile(profile_id))
    AND EXISTS (
      SELECT 1 FROM public.category_fields cf
      WHERE cf.id = field_id
        AND cf.is_public = TRUE
    )
  );

CREATE POLICY "Authenticated read accessible field values"
  ON public.profile_field_values FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          p.owner_user_id = (SELECT auth.uid())
          OR (SELECT public.is_editorial_staff())
        )
    )
    OR (
      (SELECT public.is_published_profile(profile_id))
      AND EXISTS (
        SELECT 1 FROM public.category_fields cf
        WHERE cf.id = field_id
          AND cf.is_public = TRUE
      )
    )
  );

CREATE POLICY "Owners manage field values on editable profiles"
  ON public.profile_field_values FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  );

-- profile_sections
CREATE POLICY "Anon read published sections"
  ON public.profile_sections FOR SELECT
  TO anon
  USING (
    is_visible = TRUE
    AND (SELECT public.is_published_profile(profile_id))
  );

CREATE POLICY "Authenticated read accessible sections"
  ON public.profile_sections FOR SELECT
  TO authenticated
  USING (
    (
      is_visible = TRUE
      AND (SELECT public.is_published_profile(profile_id))
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          p.owner_user_id = (SELECT auth.uid())
          OR (SELECT public.is_editorial_staff())
        )
    )
  );

CREATE POLICY "Owners manage sections on editable profiles"
  ON public.profile_sections FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  );

-- profile_media
CREATE POLICY "Anon read published media"
  ON public.profile_media FOR SELECT
  TO anon
  USING ((SELECT public.is_published_profile(profile_id)));

CREATE POLICY "Authenticated read accessible media"
  ON public.profile_media FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_published_profile(profile_id))
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          p.owner_user_id = (SELECT auth.uid())
          OR (SELECT public.is_editorial_staff())
        )
    )
  );

CREATE POLICY "Owners manage media on editable profiles"
  ON public.profile_media FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND (
          (p.owner_user_id = (SELECT auth.uid()) AND p.editorial_status IN ('draft', 'changes_requested'))
          OR (SELECT public.is_admin())
        )
    )
  );

-- profile_revisions, submissions, correction_notes, submission_events
CREATE POLICY "Owners and editorial staff view revisions"
  ON public.profile_revisions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id AND (p.owner_user_id = (SELECT auth.uid()) OR (SELECT public.is_editorial_staff()))
    )
  );

CREATE POLICY "Owners and editorial staff view submissions"
  ON public.submissions FOR SELECT
  TO authenticated
  USING (
    submitted_by = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.owner_user_id = (SELECT auth.uid()))
    OR (SELECT public.is_editorial_staff())
  );

CREATE POLICY "Owners and editorial staff view correction notes"
  ON public.correction_notes FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id AND (p.owner_user_id = (SELECT auth.uid()) OR (SELECT public.is_editorial_staff()))
    )
  );

CREATE POLICY "Editorial staff create correction notes"
  ON public.correction_notes FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    AND author_id = (SELECT auth.uid())
  );

CREATE POLICY "Owners and editorial staff view submission events"
  ON public.submission_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id AND (p.owner_user_id = (SELECT auth.uid()) OR (SELECT public.is_editorial_staff()))
    )
  );

-- payments & webhooks & subscriptions
CREATE POLICY "Users view own payments or admins view all"
  ON public.payments FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Admins only view payment webhook events"
  ON public.payment_webhook_events FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "Users view own subscriptions or admins view all"
  ON public.subscriptions FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- verification_requests & verification_documents (strictly private)
CREATE POLICY "Users view own verification requests or admins view all"
  ON public.verification_requests FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users create own verification requests"
  ON public.verification_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id AND p.owner_user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Admins update verification requests"
  ON public.verification_requests FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Users view own verification docs or admins view all"
  ON public.verification_documents FOR SELECT
  TO authenticated
  USING (uploaded_by = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users insert own verification docs"
  ON public.verification_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND storage_bucket = 'verification-documents'
    AND EXISTS (
      SELECT 1 FROM public.verification_requests vr
      WHERE vr.id = verification_request_id
        AND vr.profile_id = profile_id
        AND vr.user_id = (SELECT auth.uid())
    )
  );

-- profile_views & daily_profile_stats
CREATE POLICY "Admins view raw profile_views"
  ON public.profile_views FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "Owners or admins view daily_profile_stats"
  ON public.daily_profile_stats FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.owner_user_id = (SELECT auth.uid()))
  );

-- reviews: direct SELECT restricted to own reviews or admins (anon has zero access;
-- public approved reviews are served via get_public_reviews() RPC omitting author_user_id/moderated_by).
CREATE POLICY "Authenticated read accessible reviews"
  ON public.reviews FOR SELECT
  TO authenticated
  USING (author_user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Authenticated users submit pending reviews"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = author_user_id
    AND status = 'pending'
    AND moderated_by IS NULL
    AND (SELECT public.is_published_profile(profile_id))
  );

CREATE POLICY "Admins moderate reviews"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- notifications
CREATE POLICY "Users view and mark own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users update read state on own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- admin_settings
CREATE POLICY "Anon read public settings"
  ON public.admin_settings FOR SELECT
  TO anon
  USING (is_public = TRUE);

CREATE POLICY "Authenticated read public or admin settings"
  ON public.admin_settings FOR SELECT
  TO authenticated
  USING (is_public = TRUE OR (SELECT public.is_admin()));

CREATE POLICY "Admins manage settings"
  ON public.admin_settings FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- audit_logs
CREATE POLICY "Only admins read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- -----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKETS & POLICIES
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'profile-media',
    'profile-media',
    TRUE,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'verification-documents',
    'verification-documents',
    FALSE,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png']
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Public read profile-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'profile-media');

CREATE POLICY "Users upload own profile-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "Users update own profile-media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.profile_media pm
          JOIN public.profiles p2 ON p2.id = pm.profile_id
          WHERE pm.storage_bucket = 'profile-media'
            AND pm.storage_path = name
            AND (
              p2.editorial_status NOT IN ('draft', 'changes_requested')
              OR p2.publication_status <> 'unpublished'
              OR p2.deleted_at IS NOT NULL
            )
        )
      )
    )
  )
  WITH CHECK (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "Users delete own profile-media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.profile_media pm
          JOIN public.profiles p2 ON p2.id = pm.profile_id
          WHERE pm.storage_bucket = 'profile-media'
            AND pm.storage_path = name
            AND (
              p2.editorial_status NOT IN ('draft', 'changes_requested')
              OR p2.publication_status <> 'unpublished'
              OR p2.deleted_at IS NOT NULL
            )
        )
      )
    )
  );

CREATE POLICY "Owners and admins read verification-documents"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'verification-documents'
    AND ((storage.foldername(name))[1] = (SELECT auth.uid())::TEXT OR (SELECT public.is_admin()))
  );

CREATE POLICY "Users upload own verification-documents"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND (storage.foldername(name))[3] = 'verification'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id::TEXT = (storage.foldername(name))[2]
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
    )
  );

CREATE POLICY "Users update own verification-documents"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND NOT EXISTS (
      SELECT 1 FROM public.verification_documents vd
      WHERE vd.storage_bucket = 'verification-documents'
        AND vd.storage_path = name
    )
  )
  WITH CHECK (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

-- Ensure no security_invoker = false views remain in public;
-- public discovery & approved reviews are served via locked-down SECURITY DEFINER RPCs in 0003.
DROP VIEW IF EXISTS public.public_profiles;
DROP VIEW IF EXISTS public.public_reviews;

-- -----------------------------------------------------------------------------
-- 6. LEAST-PRIVILEGE TABLE, SEQUENCE & DEFAULT PRIVILEGES
--    Strips inherited pg_default_acl verbs (including TRUNCATE/TRIGGER/MAINTAIN)
--    and grants only the exact SQL verbs required by RLS and server operations.
-- -----------------------------------------------------------------------------

-- Baseline revoke across all 23 public tables and biznex_id_seq
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.biznex_id_seq FROM PUBLIC, anon, authenticated, service_role;

-- Sequence: ID assignment triggers run SECURITY DEFINER (postgres); block direct client nextval()
GRANT USAGE, SELECT ON SEQUENCE public.biznex_id_seq TO service_role;

-- Service role: explicit server-side CRUD on all 23 tables (no TRUNCATE, REFERENCES, TRIGGER, MAINTAIN)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.categories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.category_fields TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_field_values TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_sections TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_media TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_revisions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.correction_notes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.submission_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_webhook_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verification_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verification_documents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_views TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_profile_stats TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reviews TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notifications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_settings TO service_role;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO service_role;

-- Anon: public read-only SELECT only on public-facing tables.
-- Direct SELECT on public.profiles and public.reviews is revoked from anon;
-- public profiles & approved reviews are accessed strictly via safe SECURITY DEFINER RPCs.
GRANT SELECT ON TABLE public.categories TO anon;
GRANT SELECT ON TABLE public.category_fields TO anon;
GRANT SELECT ON TABLE public.profile_field_values TO anon;
GRANT SELECT ON TABLE public.profile_sections TO anon;
GRANT SELECT ON TABLE public.profile_media TO anon;
GRANT SELECT ON TABLE public.admin_settings TO anon;

-- Authenticated: strictly aligned with RLS policies (column-scoped UPDATE where narrow)
GRANT SELECT, UPDATE (full_name, phone_country_code, phone_number, city, state, timezone, avatar_url)
  ON TABLE public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.category_fields TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_field_values TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_sections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_media TO authenticated;
GRANT SELECT ON TABLE public.profile_revisions TO authenticated;
GRANT SELECT ON TABLE public.submissions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.correction_notes TO authenticated;
GRANT SELECT ON TABLE public.submission_events TO authenticated;
GRANT SELECT ON TABLE public.payments TO authenticated;
GRANT SELECT ON TABLE public.payment_webhook_events TO authenticated;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.verification_requests TO authenticated;
GRANT SELECT, INSERT ON TABLE public.verification_documents TO authenticated;
GRANT SELECT ON TABLE public.profile_views TO authenticated;
GRANT SELECT ON TABLE public.daily_profile_stats TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.reviews TO authenticated;
GRANT SELECT, UPDATE (is_read) ON TABLE public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_settings TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

-- Future objects created by postgres in schema public receive zero default privileges
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
