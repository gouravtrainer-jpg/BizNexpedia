-- =============================================================================
-- BizNexpedia Phase 6 Runtime & Security Hotfix Migration
-- File: 202612190003_runtime_security_hotfix.sql
--
-- Resolves 3 critical bugs discovered during Phase 6 live PostgreSQL testing:
--   1. public.claim_razorpay_webhook_event: replace invalid pg_catalog.trim(...)
--      with pg_catalog.btrim(...) (fixes runtime ERROR 42883).
--   2. public.consume_rate_limit: replace invalid pg_catalog.trim(...) with
--      pg_catalog.btrim(...) (fixes runtime ERROR 42883).
--   3. public.guard_profile_privileged_columns() & public.guard_article_privileged_columns():
--      Change from SECURITY DEFINER to SECURITY INVOKER so CURRENT_USER reflects
--      the calling role ('authenticated' vs 'postgres'/'service_role') instead of
--      always evaluating to 'postgres' and bypassing column protections.
--      Also harden articles UPDATE RLS WITH CHECK for defense in depth.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FIX F-04 WEBHOOK CLAIM RPC (pg_catalog.btrim)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_razorpay_webhook_event(
  p_event_id TEXT,
  p_event_type TEXT,
  p_payload_json JSONB,
  p_stale_after_seconds INTEGER DEFAULT 300
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inserted_id UUID;
  v_reclaimed_id UUID;
  v_status TEXT;
  v_stale_secs INTEGER := GREATEST(30, COALESCE(p_stale_after_seconds, 300));
BEGIN
  IF p_event_id IS NULL OR pg_catalog.length(pg_catalog.btrim(p_event_id)) = 0 THEN
    RAISE EXCEPTION 'Webhook event ID cannot be empty' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.payment_webhook_events (
    razorpay_event_id,
    event_type,
    payload_json,
    signature_valid,
    processing_status,
    attempt_count,
    last_attempted_at
  )
  VALUES (
    p_event_id,
    COALESCE(NULLIF(pg_catalog.btrim(p_event_type), ''), 'unknown'),
    COALESCE(p_payload_json, '{}'::JSONB),
    TRUE,
    'processing',
    1,
    pg_catalog.now()
  )
  ON CONFLICT (razorpay_event_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    RETURN 'claimed';
  END IF;

  UPDATE public.payment_webhook_events
  SET
    processing_status = 'processing',
    processing_error = NULL,
    attempt_count = attempt_count + 1,
    last_attempted_at = pg_catalog.now(),
    payload_json = COALESCE(p_payload_json, payload_json),
    signature_valid = TRUE
  WHERE razorpay_event_id = p_event_id
    AND (
      processing_status = 'failed'
      OR (
        processing_status = 'processing'
        AND last_attempted_at < pg_catalog.now() - pg_catalog.make_interval(secs => v_stale_secs)
      )
    )
  RETURNING id INTO v_reclaimed_id;

  IF v_reclaimed_id IS NOT NULL THEN
    RETURN 'reclaimed';
  END IF;

  SELECT processing_status INTO v_status
  FROM public.payment_webhook_events
  WHERE razorpay_event_id = p_event_id;

  IF v_status = 'processed' THEN
    RETURN 'already_processed';
  END IF;

  RETURN 'in_progress';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_razorpay_webhook_event(TEXT, TEXT, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_razorpay_webhook_event(TEXT, TEXT, JSONB, INTEGER) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. FIX F-02 DISTRIBUTED RATE LIMIT RPC (pg_catalog.btrim)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_window_interval INTERVAL := pg_catalog.make_interval(
    secs => GREATEST(1.0, (COALESCE(p_window_ms, 60000)::DOUBLE PRECISION / 1000.0))
  );
  v_hit_count INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_limit INTEGER := GREATEST(1, COALESCE(p_max_requests, 1));
BEGIN
  IF p_key IS NULL OR pg_catalog.length(pg_catalog.btrim(p_key)) = 0 THEN
    RAISE EXCEPTION 'Rate limit key cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.random() < 0.02 THEN
    DELETE FROM public.rate_limit_buckets
    WHERE window_expires_at < v_now - INTERVAL '5 minutes';
  END IF;

  INSERT INTO public.rate_limit_buckets (
    bucket_key,
    hit_count,
    window_expires_at,
    updated_at
  )
  VALUES (
    p_key,
    1,
    v_now + v_window_interval,
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN public.rate_limit_buckets.window_expires_at <= v_now THEN 1
      ELSE public.rate_limit_buckets.hit_count + 1
    END,
    window_expires_at = CASE
      WHEN public.rate_limit_buckets.window_expires_at <= v_now THEN v_now + v_window_interval
      ELSE public.rate_limit_buckets.window_expires_at
    END,
    updated_at = v_now
  RETURNING
    public.rate_limit_buckets.hit_count,
    public.rate_limit_buckets.window_expires_at
  INTO v_hit_count, v_expires_at;

  allowed := v_hit_count <= v_limit;
  remaining := GREATEST(0, v_limit - v_hit_count);
  retry_after_seconds := GREATEST(
    1,
    pg_catalog.ceil(EXTRACT(EPOCH FROM (v_expires_at - v_now)))::INTEGER
  );
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. FIX SECURITY INVOKER ON PRIVILEGED COLUMN GUARD TRIGGERS
--    Removes SECURITY DEFINER so CURRENT_USER reflects the actual session role
--    ('authenticated' vs 'postgres' / 'service_role') instead of always 'postgres'.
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

  IF OLD.editorial_status NOT IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type) THEN
    RAISE EXCEPTION 'Profile cannot be edited in current editorial status: %', OLD.editorial_status;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_privileged_columns() FROM PUBLIC, anon, authenticated, service_role;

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
  IF NEW.publication_status IS DISTINCT FROM OLD.publication_status THEN
    RAISE EXCEPTION 'Only administrators can change publication_status';
  END IF;
  IF NEW.editorial_status IS DISTINCT FROM OLD.editorial_status
     AND NEW.editorial_status NOT IN ('draft'::public.editorial_status_type, 'submitted'::public.editorial_status_type) THEN
    RAISE EXCEPTION 'Approved authors cannot self-approve or reject articles';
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
  IF NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.published_by IS DISTINCT FROM OLD.published_by THEN
    RAISE EXCEPTION 'Unauthorized modification of publication metadata';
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

-- Defense-in-depth RLS hardening for non-staff article updates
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
      AND editorial_status IN ('draft'::public.editorial_status_type, 'submitted'::public.editorial_status_type)
      AND publication_status = 'unpublished'::public.publication_status_type
      AND is_featured = FALSE
      AND is_editors_pick = FALSE
      AND is_scheduled = FALSE
      AND published_at IS NULL
      AND published_by IS NULL
    )
  );
