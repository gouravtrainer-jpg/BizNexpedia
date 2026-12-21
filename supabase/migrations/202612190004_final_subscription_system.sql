-- =============================================================================
-- BizNexpedia Final Subscription System (Forward-Only Migration)
-- File: supabase/migrations/202612190004_final_subscription_system.sql
--
-- Aligns PostgreSQL schema, RLS helpers, Razorpay webhook settlement, and
-- configurable Individual (₹299/yr) / Business (₹499/yr) Premium plans without
-- modifying any earlier migration files or deleting existing production data.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Account Type on user_profiles + Grant Provenance on article_subscriptions
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'individual';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_profiles_account_type'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT chk_user_profiles_account_type
      CHECK (account_type IN ('individual', 'business'));
  END IF;
END $$;

ALTER TABLE public.article_subscriptions
  ADD COLUMN IF NOT EXISTS grant_source TEXT NOT NULL DEFAULT 'razorpay',
  ADD COLUMN IF NOT EXISTS granted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS grant_reason TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_article_subscriptions_grant_source'
  ) THEN
    ALTER TABLE public.article_subscriptions
      ADD CONSTRAINT chk_article_subscriptions_grant_source
      CHECK (grant_source IN ('razorpay', 'manual_admin'));
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Manual Subscription Requests Table (Never auto-activates Premium)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  requested_account_type TEXT NOT NULL CHECK (requested_account_type IN ('individual', 'business')),
  requested_plan_code TEXT NOT NULL CHECK (requested_plan_code IN ('individual_premium_annual', 'business_premium_annual')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  user_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  granted_subscription_id UUID REFERENCES public.article_subscriptions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_requests_user_status
  ON public.subscription_requests(user_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_subscription_requests_updated_at ON public.subscription_requests;
CREATE TRIGGER trg_subscription_requests_updated_at
  BEFORE UPDATE ON public.subscription_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscription_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.subscription_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.subscription_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.subscription_requests TO service_role;

DROP POLICY IF EXISTS "Users read own subscription requests or admins" ON public.subscription_requests;
CREATE POLICY "Users read own subscription requests or admins"
  ON public.subscription_requests FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "Users create own pending subscription requests" ON public.subscription_requests;
CREATE POLICY "Users create own pending subscription requests"
  ON public.subscription_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND granted_subscription_id IS NULL
  );

-- -----------------------------------------------------------------------------
-- 3. Update handle_new_auth_user() to capture account_type from auth user_metadata
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_account_type TEXT := COALESCE(NEW.raw_user_meta_data ->> 'account_type', 'individual');
BEGIN
  IF v_account_type NOT IN ('individual', 'business') THEN
    v_account_type := 'individual';
  END IF;

  INSERT INTO public.user_profiles (id, full_name, email, phone_country_code, phone_number, account_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'phone_country_code', '+91'),
    COALESCE(NEW.raw_user_meta_data ->> 'phone_number', ''),
    v_account_type
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'contributor')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Update can_author_articles() so all non-suspended accounts can save drafts,
--    and update article RLS so Individual Free can draft but only eligible accounts
--    can submit to editorial review (and NEVER self-approve/publish).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_author_articles()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT auth.uid()) IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.article_authors aa
      WHERE aa.user_id = (SELECT auth.uid())
        AND aa.status = 'suspended'
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.can_author_articles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_author_articles() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_submit_articles()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.is_editorial_staff()
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.article_authors aa
        WHERE aa.user_id = (SELECT auth.uid())
          AND aa.status = 'suspended'
      )
      AND (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = (SELECT auth.uid())
            AND up.account_type = 'business'
        )
        OR EXISTS (
          SELECT 1 FROM public.article_subscriptions s
          WHERE s.user_id = (SELECT auth.uid())
            AND s.status IN ('active'::public.subscription_status_type, 'expiring'::public.subscription_status_type)
            AND s.ends_at > pg_catalog.now()
        )
        OR EXISTS (
          SELECT 1 FROM public.article_authors aa
          WHERE aa.user_id = (SELECT auth.uid())
            AND aa.is_approved_author = TRUE
            AND (aa.status IS NULL OR aa.status = 'approved')
        )
      )
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.can_submit_articles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_submit_articles() TO authenticated, service_role;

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

-- -----------------------------------------------------------------------------
-- 5. Seed Exact Authoritative Config Defaults in admin_settings & Free Base Categories
-- -----------------------------------------------------------------------------
UPDATE public.categories
SET
  is_paid_required = FALSE,
  default_plan_amount_paise = 0,
  validity_days = 365
WHERE slug IN ('individual', 'business', 'brand');

INSERT INTO public.admin_settings (setting_key, setting_value, is_public)
VALUES (
  'account_subscription_config',
  '{
    "individual_premium_amount_paise": 29900,
    "business_premium_amount_paise": 49900,
    "validity_days": 365,
    "grace_period_days": 0,
    "individual_free_max_gallery_images": 0,
    "individual_premium_max_gallery_images": 10,
    "business_free_max_gallery_images": 0,
    "business_premium_max_gallery_images": 10,
    "max_images_per_article": 10,
    "max_image_size_bytes": 5242880,
    "max_premium_storage_bytes": 524288000
  }'::JSONB,
  TRUE
)
ON CONFLICT (setting_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. Extend process_razorpay_payment_captured() for Individual & Business Plans
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_razorpay_payment_captured(
  p_order_id TEXT,
  p_payment_id TEXT,
  p_method TEXT,
  p_amount_paise BIGINT,
  p_currency TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_payment RECORD;
  v_art_pay RECORD;
  v_validity_days INTEGER := 365;
  v_plan_name TEXT := 'Standard Annual Plan';
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_ends_at TIMESTAMPTZ;
  v_cfg JSONB := '{}'::jsonb;
  v_quota_bytes BIGINT := 524288000;
  v_max_imgs INTEGER := 10;
  v_max_img_bytes BIGINT := 5242880;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_payment.status NOT IN ('pending', 'failed') THEN
      RETURN pg_catalog.jsonb_build_object('status', 'already_settled', 'scope', 'profile', 'paymentId', v_payment.id);
    END IF;

    IF p_currency IS NOT NULL AND pg_catalog.upper(p_currency) <> 'INR' THEN
      RAISE EXCEPTION 'Currency mismatch against server payment order' USING ERRCODE = '22023';
    END IF;

    IF p_amount_paise IS NOT NULL AND p_amount_paise <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'Captured amount mismatch against server payment order' USING ERRCODE = '22023';
    END IF;

    UPDATE public.payments
    SET
      razorpay_payment_id = COALESCE(NULLIF(p_payment_id, ''), razorpay_payment_id),
      status = 'paid',
      payment_method = COALESCE(p_method, payment_method),
      paid_at = v_now,
      updated_at = v_now
    WHERE id = v_payment.id;

    SELECT
      COALESCE(c.validity_days, 365),
      COALESCE(c.singular_name, 'Standard') || ' Annual Plan'
    INTO v_validity_days, v_plan_name
    FROM public.profiles p
    LEFT JOIN public.categories c ON c.id = p.category_id
    WHERE p.id = v_payment.profile_id;

    v_ends_at := v_now + pg_catalog.make_interval(days => GREATEST(1, v_validity_days));

    INSERT INTO public.subscriptions (
      profile_id, user_id, payment_id, plan_name, status, starts_at, ends_at
    )
    VALUES (
      v_payment.profile_id, v_payment.user_id, v_payment.id, v_plan_name, 'active', v_now, v_ends_at
    )
    ON CONFLICT (payment_id) WHERE payment_id IS NOT NULL DO NOTHING;

    UPDATE public.profiles
    SET
      payment_status = 'paid',
      subscription_status = 'active',
      updated_at = v_now
    WHERE id = v_payment.profile_id;

    RETURN pg_catalog.jsonb_build_object(
      'status', 'captured',
      'scope', 'profile',
      'paymentId', v_payment.id,
      'profileId', v_payment.profile_id
    );
  END IF;

  SELECT * INTO v_art_pay
  FROM public.article_payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_order');
  END IF;

  IF v_art_pay.status NOT IN ('pending', 'failed') THEN
    RETURN pg_catalog.jsonb_build_object('status', 'already_settled', 'scope', 'article', 'paymentId', v_art_pay.id);
  END IF;

  IF p_currency IS NOT NULL AND pg_catalog.upper(p_currency) <> 'INR' THEN
    RAISE EXCEPTION 'Currency mismatch against server account payment order' USING ERRCODE = '22023';
  END IF;

  IF p_amount_paise IS NOT NULL AND p_amount_paise <> v_art_pay.amount_paise THEN
    RAISE EXCEPTION 'Captured amount mismatch against server account payment order' USING ERRCODE = '22023';
  END IF;

  SELECT setting_value INTO v_cfg
  FROM public.admin_settings
  WHERE setting_key = 'account_subscription_config';

  IF v_cfg IS NULL THEN
    SELECT setting_value INTO v_cfg
    FROM public.admin_settings
    WHERE setting_key = 'article_monetization_config';
  END IF;

  v_validity_days := GREATEST(1, COALESCE((v_cfg->>'validity_days')::INTEGER, (v_cfg->>'author_plan_validity_days')::INTEGER, 365));
  v_quota_bytes := GREATEST(1048576, COALESCE((v_cfg->>'max_premium_storage_bytes')::BIGINT, (v_cfg->>'max_author_storage_bytes')::BIGINT, 524288000));
  v_max_imgs := GREATEST(1, COALESCE((v_cfg->>'max_images_per_article')::INTEGER, 10));
  v_max_img_bytes := GREATEST(1048576, COALESCE((v_cfg->>'max_image_size_bytes')::BIGINT, 5242880));
  v_ends_at := v_now + pg_catalog.make_interval(days => v_validity_days);

  v_plan_name := CASE v_art_pay.plan_code
    WHEN 'business_premium_annual' THEN 'Business Premium (Annual)'
    WHEN 'individual_premium_annual' THEN 'Individual Premium (Annual)'
    ELSE 'Author Media & Photo Annual Plan'
  END;

  UPDATE public.article_payments
  SET
    razorpay_payment_id = COALESCE(NULLIF(p_payment_id, ''), razorpay_payment_id),
    payment_method = COALESCE(p_method, payment_method),
    status = 'paid',
    paid_at = v_now,
    updated_at = v_now
  WHERE id = v_art_pay.id;

  INSERT INTO public.article_subscriptions (
    user_id, payment_id, plan_code, plan_name, status,
    storage_quota_bytes, max_images_per_article, max_image_size_bytes,
    starts_at, ends_at, grant_source
  )
  VALUES (
    v_art_pay.user_id, v_art_pay.id, v_art_pay.plan_code, v_plan_name, 'active',
    v_quota_bytes, v_max_imgs, v_max_img_bytes, v_now, v_ends_at, 'razorpay'
  )
  ON CONFLICT (payment_id) WHERE payment_id IS NOT NULL DO NOTHING;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'captured',
    'scope', 'account',
    'paymentId', v_art_pay.id,
    'userId', v_art_pay.user_id,
    'planCode', v_art_pay.plan_code
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) TO service_role;
