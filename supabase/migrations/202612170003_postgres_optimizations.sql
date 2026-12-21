-- =============================================================================
-- BizNexpedia Postgres Query, Index & Atomic Analytics RPC Optimization
-- File: 202612170003_postgres_optimizations.sql
-- Safe & non-destructive: installs pg_trgm in extensions schema, adds partial,
-- composite, FK, and unique indexes, plus SQL aggregation & atomic analytics RPCs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TRIGRAM EXTENSION IN `extensions` SCHEMA (Never `public`)
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 2. PARTIAL, COMPOSITE & UNIQUE INDEXES FOR DISCOVERY & BILLING INTEGRITY
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_pub_featured_rank
  ON public.profiles (featured_rank ASC NULLS LAST)
  WHERE publication_status = 'published' AND deleted_at IS NULL AND is_featured = TRUE;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_published_at
  ON public.profiles (is_featured DESC, published_at DESC NULLS LAST)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_views
  ON public.profiles (view_count DESC)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_verified
  ON public.profiles (published_at DESC NULLS LAST)
  WHERE publication_status = 'published' AND deleted_at IS NULL AND verification_status = 'verified';

CREATE INDEX IF NOT EXISTS idx_profiles_pub_state_city
  ON public.profiles (state, city)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_updated_active
  ON public.profiles (updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_unique_payment
  ON public.subscriptions (payment_id)
  WHERE payment_id IS NOT NULL;

-- GIN trigram indexes for fast ILIKE / BizNex ID / city matching on published rows
CREATE INDEX IF NOT EXISTS idx_profiles_pub_display_name_trgm
  ON public.profiles USING GIN (display_name extensions.gin_trgm_ops)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_city_trgm
  ON public.profiles USING GIN (city extensions.gin_trgm_ops)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_industry_trgm
  ON public.profiles USING GIN (primary_industry_or_role extensions.gin_trgm_ops)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_pub_biznex_id_trgm
  ON public.profiles USING GIN (biznex_id extensions.gin_trgm_ops)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. FOREIGN KEY INDEXES (Prevents Seq Scans on JOINs & ON DELETE Actions)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_roles_assigned_by ON public.user_roles(assigned_by);
CREATE INDEX IF NOT EXISTS idx_profiles_category_id ON public.profiles(category_id);
CREATE INDEX IF NOT EXISTS idx_profiles_published_by ON public.profiles(published_by);
CREATE INDEX IF NOT EXISTS idx_profile_field_values_field_id ON public.profile_field_values(field_id);
CREATE INDEX IF NOT EXISTS idx_profile_media_uploaded_by ON public.profile_media(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_profile_revisions_created_by ON public.profile_revisions(created_by);
CREATE INDEX IF NOT EXISTS idx_submissions_revision_id ON public.submissions(revision_id);
CREATE INDEX IF NOT EXISTS idx_submissions_submitted_by ON public.submissions(submitted_by);
CREATE INDEX IF NOT EXISTS idx_submissions_reviewer_id ON public.submissions(assigned_reviewer_id);
CREATE INDEX IF NOT EXISTS idx_correction_notes_submission_id ON public.correction_notes(submission_id);
CREATE INDEX IF NOT EXISTS idx_correction_notes_author_id ON public.correction_notes(author_id);
CREATE INDEX IF NOT EXISTS idx_submission_events_submission_id ON public.submission_events(submission_id);
CREATE INDEX IF NOT EXISTS idx_submission_events_actor_id ON public.submission_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_payment_id ON public.subscriptions(payment_id);
CREATE INDEX IF NOT EXISTS idx_verification_requests_user_id ON public.verification_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_verification_requests_reviewer_id ON public.verification_requests(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_verification_docs_profile_id ON public.verification_documents(profile_id);
CREATE INDEX IF NOT EXISTS idx_verification_docs_uploaded_by ON public.verification_documents(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_reviews_author_user_id ON public.reviews(author_user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_moderated_by ON public.reviews(moderated_by);
CREATE INDEX IF NOT EXISTS idx_notifications_profile_id ON public.notifications(profile_id);
CREATE INDEX IF NOT EXISTS idx_admin_settings_updated_by ON public.admin_settings(updated_by);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs(actor_id);

-- -----------------------------------------------------------------------------
-- 4. AGGREGATION, PUBLIC DISCOVERY, ATOMIC SUBMISSION & ANALYTICS RPCs
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_published_category_counts()
RETURNS TABLE (slug TEXT, published_count BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.slug, COUNT(p.id)::BIGINT AS published_count
  FROM public.categories c
  LEFT JOIN public.profiles p
    ON p.category_id = c.id
   AND p.publication_status = 'published'
   AND p.deleted_at IS NULL
  WHERE c.is_active = TRUE
  GROUP BY c.slug;
$$;

REVOKE ALL ON FUNCTION public.get_published_category_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_category_counts() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_profiles(
  p_query TEXT DEFAULT NULL,
  p_category_slug TEXT DEFAULT NULL,
  p_category_slugs TEXT[] DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_state TEXT DEFAULT NULL,
  p_industry TEXT DEFAULT NULL,
  p_verified_only BOOLEAN DEFAULT FALSE,
  p_featured_only BOOLEAN DEFAULT FALSE,
  p_sort TEXT DEFAULT 'featured_first',
  p_limit INTEGER DEFAULT 12,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  biznex_id TEXT,
  slug TEXT,
  category_id UUID,
  display_name TEXT,
  tagline TEXT,
  overview TEXT,
  primary_industry_or_role TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  logo_url TEXT,
  cover_url TEXT,
  verification_status TEXT,
  is_featured BOOLEAN,
  featured_rank INTEGER,
  published_at TIMESTAMPTZ,
  view_count BIGINT,
  updated_at TIMESTAMPTZ,
  category_json JSONB,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH filtered AS (
    SELECT
      p.id,
      p.biznex_id,
      p.slug,
      p.category_id,
      p.display_name,
      p.tagline,
      p.overview,
      p.primary_industry_or_role,
      p.city,
      p.state,
      p.country,
      p.logo_url,
      p.cover_url,
      p.verification_status::TEXT AS verification_status,
      p.is_featured,
      p.featured_rank,
      p.published_at,
      p.view_count,
      p.updated_at,
      p.created_at,
      pg_catalog.jsonb_build_object(
        'id', c.id,
        'slug', c.slug,
        'name', c.name,
        'singular_name', c.singular_name,
        'icon', c.icon,
        'id_prefix', c.id_prefix
      ) AS category_json
    FROM public.profiles p
    INNER JOIN public.categories c ON c.id = p.category_id
    WHERE p.publication_status = 'published'
      AND p.deleted_at IS NULL
      AND c.is_active = TRUE
      AND (
        p_category_slug IS NULL
        OR p_category_slug = ''
        OR p_category_slug = 'all'
        OR c.slug = p_category_slug
      )
      AND (
        p_category_slugs IS NULL
        OR c.slug = ANY(p_category_slugs)
      )
      AND (
        p_state IS NULL
        OR p_state = ''
        OR p_state = 'all'
        OR p.state = p_state
      )
      AND (
        p_city IS NULL
        OR pg_catalog.btrim(p_city) = ''
        OR p.city ILIKE '%' || pg_catalog.btrim(p_city) || '%'
      )
      AND (
        p_industry IS NULL
        OR pg_catalog.btrim(p_industry) = ''
        OR p.primary_industry_or_role ILIKE '%' || pg_catalog.btrim(p_industry) || '%'
      )
      AND (
        NOT COALESCE(p_verified_only, FALSE)
        OR p.verification_status = 'verified'
      )
      AND (
        NOT COALESCE(p_featured_only, FALSE)
        OR p.is_featured = TRUE
      )
      AND (
        p_query IS NULL
        OR pg_catalog.btrim(p_query) = ''
        OR (
          CASE
            WHEN pg_catalog.btrim(p_query) ~* '^bnp-' THEN
              p.biznex_id ILIKE pg_catalog.btrim(p_query) || '%'
            ELSE
              p.search_vector @@ pg_catalog.websearch_to_tsquery('english', pg_catalog.btrim(p_query))
          END
        )
      )
  )
  SELECT
    f.id,
    f.biznex_id,
    f.slug,
    f.category_id,
    f.display_name,
    f.tagline,
    f.overview,
    f.primary_industry_or_role,
    f.city,
    f.state,
    f.country,
    f.logo_url,
    f.cover_url,
    f.verification_status,
    f.is_featured,
    f.featured_rank,
    f.published_at,
    f.view_count,
    f.updated_at,
    f.category_json,
    COUNT(*) OVER()::BIGINT AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'featured_rank' THEN f.featured_rank END ASC NULLS LAST,
    CASE WHEN p_sort = 'view_count' THEN f.view_count END DESC,
    CASE WHEN p_sort = 'featured_first' THEN f.is_featured END DESC,
    f.published_at DESC NULLS LAST,
    f.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 1000)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_profile_by_slug(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  biznex_id TEXT,
  slug TEXT,
  category_id UUID,
  display_name TEXT,
  tagline TEXT,
  overview TEXT,
  description TEXT,
  primary_industry_or_role TEXT,
  established_year INTEGER,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  district TEXT,
  state TEXT,
  pin_code TEXT,
  country TEXT,
  public_email TEXT,
  public_phone_country_code TEXT,
  public_phone TEXT,
  website_url TEXT,
  social_links JSONB,
  logo_url TEXT,
  cover_url TEXT,
  publication_status TEXT,
  verification_status TEXT,
  is_featured BOOLEAN,
  published_at TIMESTAMPTZ,
  view_count BIGINT,
  contact_click_count BIGINT,
  seo_title TEXT,
  seo_description TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  category_json JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.biznex_id,
    p.slug,
    p.category_id,
    p.display_name,
    p.tagline,
    p.overview,
    p.description,
    p.primary_industry_or_role,
    p.established_year,
    p.address_line1,
    p.address_line2,
    p.city,
    p.district,
    p.state,
    p.pin_code,
    p.country,
    p.public_email,
    p.public_phone_country_code,
    p.public_phone,
    p.website_url,
    p.social_links,
    p.logo_url,
    p.cover_url,
    p.publication_status::TEXT AS publication_status,
    p.verification_status::TEXT AS verification_status,
    p.is_featured,
    p.published_at,
    p.view_count,
    p.contact_click_count,
    p.seo_title,
    p.seo_description,
    p.created_at,
    p.updated_at,
    pg_catalog.jsonb_build_object(
      'id', c.id,
      'slug', c.slug,
      'name', c.name,
      'singular_name', c.singular_name,
      'description', c.description,
      'icon', c.icon,
      'id_prefix', c.id_prefix,
      'is_paid_required', c.is_paid_required,
      'default_plan_amount_paise', c.default_plan_amount_paise,
      'validity_days', c.validity_days,
      'sort_order', c.sort_order,
      'is_active', c.is_active
    ) AS category_json
  FROM public.profiles p
  INNER JOIN public.categories c ON c.id = p.category_id
  WHERE p.slug = p_slug
    AND p.publication_status = 'published'
    AND p.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_profile_by_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile_by_slug(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_reviews(
  p_profile_id UUID,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  profile_id UUID,
  rating SMALLINT,
  title TEXT,
  body TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id,
    r.profile_id,
    r.rating,
    r.title,
    r.body,
    r.status,
    r.created_at,
    r.updated_at
  FROM public.reviews r
  WHERE r.profile_id = p_profile_id
    AND r.status = 'approved'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = r.profile_id
        AND p.publication_status = 'published'
        AND p.deleted_at IS NULL
    )
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_public_reviews(UUID, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_reviews(UUID, INTEGER, INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_profile(p_profile_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_profile public.profiles%ROWTYPE;
  v_from_status public.editorial_status_type;
  v_is_resubmission BOOLEAN;
  v_next_rev INTEGER;
  v_field_values JSONB;
  v_sections JSONB;
  v_media JSONB;
  v_revision public.profile_revisions%ROWTYPE;
  v_submission public.submissions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_profile.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the profile owner can submit for review' USING ERRCODE = '42501';
  END IF;

  v_from_status := v_profile.editorial_status;

  IF v_from_status NOT IN ('draft', 'changes_requested') THEN
    RAISE EXCEPTION 'Cannot submit profile from editorial status: %', v_from_status
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.btrim(COALESCE(v_profile.display_name, '')) = ''
     OR pg_catalog.btrim(COALESCE(v_profile.overview, '')) = ''
     OR pg_catalog.btrim(COALESCE(v_profile.city, '')) = ''
     OR pg_catalog.btrim(COALESCE(v_profile.state, '')) = '' THEN
    RAISE EXCEPTION 'Please complete Name, Overview, City, and State before submitting.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET editorial_status = 'submitted'
  WHERE id = p_profile_id
    AND owner_user_id = v_uid
    AND editorial_status = v_from_status
    AND deleted_at IS NULL
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile state changed concurrently' USING ERRCODE = '22023';
  END IF;

  v_is_resubmission := (v_from_status = 'changes_requested');

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(fv) || pg_catalog.jsonb_build_object(
        'field',
        pg_catalog.jsonb_build_object('field_key', cf.field_key, 'label', cf.label)
      )
    ),
    '[]'::jsonb
  )
  INTO v_field_values
  FROM public.profile_field_values fv
  LEFT JOIN public.category_fields cf ON cf.id = fv.field_id
  WHERE fv.profile_id = p_profile_id;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) ORDER BY s.sort_order), '[]'::jsonb)
  INTO v_sections
  FROM public.profile_sections s
  WHERE s.profile_id = p_profile_id;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) ORDER BY m.sort_order), '[]'::jsonb)
  INTO v_media
  FROM public.profile_media m
  WHERE m.profile_id = p_profile_id;

  SELECT COALESCE(MAX(r.revision_number), 0) + 1
  INTO v_next_rev
  FROM public.profile_revisions r
  WHERE r.profile_id = p_profile_id;

  INSERT INTO public.profile_revisions (
    profile_id, revision_number, reason, created_by, snapshot_json
  )
  VALUES (
    p_profile_id,
    v_next_rev,
    CASE WHEN v_is_resubmission THEN 'resubmission' ELSE 'submission' END,
    v_uid,
    pg_catalog.jsonb_build_object(
      'profile', pg_catalog.to_jsonb(v_profile),
      'fieldValues', v_field_values,
      'sections', v_sections,
      'media', v_media
    )
  )
  RETURNING * INTO v_revision;

  IF v_is_resubmission THEN
    UPDATE public.correction_notes
    SET is_resolved = TRUE, resolved_at = pg_catalog.now()
    WHERE profile_id = p_profile_id
      AND is_resolved = FALSE;
  END IF;

  INSERT INTO public.submissions (
    profile_id, revision_id, submitted_by, status
  )
  VALUES (
    p_profile_id, v_revision.id, v_uid, 'submitted'::public.editorial_status_type
  )
  RETURNING * INTO v_submission;

  INSERT INTO public.submission_events (
    profile_id, submission_id, actor_id, actor_role, event_type, from_status, to_status, note
  )
  VALUES (
    p_profile_id,
    v_submission.id,
    v_uid,
    'contributor',
    CASE WHEN v_is_resubmission THEN 'resubmitted' ELSE 'submitted' END,
    v_from_status::TEXT,
    'submitted',
    CASE
      WHEN v_is_resubmission THEN 'Resubmitted after corrections (Revision #' || v_next_rev || ')'
      ELSE 'Submitted for editorial review (Revision #' || v_next_rev || ')'
    END
  );

  RETURN pg_catalog.jsonb_build_object(
    'submission', pg_catalog.to_jsonb(v_submission),
    'revision', pg_catalog.to_jsonb(v_revision),
    'revisionNumber', v_next_rev,
    'isResubmission', v_is_resubmission,
    'fromStatus', v_from_status::TEXT,
    'displayName', v_profile.display_name,
    'biznexId', v_profile.biznex_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_profile(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.submit_profile(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_profile_analytics_event(
  p_profile_id UUID,
  p_event_type TEXT,
  p_viewer_hash TEXT,
  p_referrer TEXT DEFAULT '',
  p_user_agent TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_today DATE := (pg_catalog.now() AT TIME ZONE 'UTC')::DATE;
  v_is_view BOOLEAN := (p_event_type = 'view');
BEGIN
  IF p_event_type NOT IN ('view', 'contact_click') THEN
    RETURN FALSE;
  END IF;

  UPDATE public.profiles
  SET
    view_count = view_count + CASE WHEN v_is_view THEN 1 ELSE 0 END,
    contact_click_count = contact_click_count + CASE WHEN v_is_view THEN 0 ELSE 1 END
  WHERE id = p_profile_id
    AND publication_status = 'published'
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.profile_views (
    profile_id, event_type, viewer_hash, referrer, user_agent_summary
  )
  VALUES (
    p_profile_id, p_event_type, p_viewer_hash,
    pg_catalog.left(COALESCE(p_referrer, ''), 200),
    pg_catalog.left(COALESCE(p_user_agent, ''), 120)
  );

  INSERT INTO public.daily_profile_stats (
    profile_id, stat_date, views_count, contact_clicks_count
  )
  VALUES (
    p_profile_id, v_today,
    CASE WHEN v_is_view THEN 1 ELSE 0 END,
    CASE WHEN v_is_view THEN 0 ELSE 1 END
  )
  ON CONFLICT (profile_id, stat_date) DO UPDATE SET
    views_count = public.daily_profile_stats.views_count + EXCLUDED.views_count,
    contact_clicks_count = public.daily_profile_stats.contact_clicks_count + EXCLUDED.contact_clicks_count;

  RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_profile_analytics_event(UUID, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_profile_analytics_event(UUID, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
