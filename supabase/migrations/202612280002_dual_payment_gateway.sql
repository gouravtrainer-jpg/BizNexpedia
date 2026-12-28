-- =============================================================================
-- BizNexpedia Migration: Dual Payment Gateway (Manual + Razorpay Online)
-- File: supabase/migrations/202612280002_dual_payment_gateway.sql
--
-- Forward-only, idempotent migration:
--   * Preserves all existing payments, article_payments, subscriptions,
--     article_subscriptions, subscription_requests, and RLS policies.
--   * Adds optional Razorpay tracking, gateway_status, receipt, and refund
--     audit columns cleanly without changing status enums.
--   * Extends subscription_requests.status CHECK constraint to allow
--     'more_info_required' for administrator correction requests.
--   * Seeds non-secret 'payment_gateway_config' in public.admin_settings with
--     safe defaults (manual_enabled=true, razorpay_enabled=false, tax_percent=0).
--   * Updates process_razorpay_payment_captured(), process_razorpay_payment_failed(),
--     and process_razorpay_payment_refunded() while keeping exact function
--     signatures, SECURITY DEFINER, SET search_path = '', and GRANT EXECUTE.
-- =============================================================================

-- 1. Extend payment & article_payment tracking columns cleanly
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS receipt TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS gateway_status TEXT DEFAULT 'created',
  ADD COLUMN IF NOT EXISTS refund_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ;

ALTER TABLE public.article_payments
  ADD COLUMN IF NOT EXISTS receipt TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS gateway_status TEXT DEFAULT 'created',
  ADD COLUMN IF NOT EXISTS refund_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ;

-- Backfill gateway_status safely on any pre-existing settled rows
UPDATE public.payments
SET gateway_status = CASE
  WHEN status = 'paid' THEN 'captured'
  WHEN status = 'failed' THEN 'failed'
  WHEN status = 'refunded' THEN 'refunded'
  ELSE 'created'
END
WHERE gateway_status IS NULL OR gateway_status = 'created';

UPDATE public.article_payments
SET gateway_status = CASE
  WHEN status = 'paid' THEN 'captured'
  WHEN status = 'failed' THEN 'failed'
  WHEN status = 'refunded' THEN 'refunded'
  ELSE 'created'
END
WHERE gateway_status IS NULL OR gateway_status = 'created';

-- 2. Extend manual subscription_requests status constraint to allow more_info_required
ALTER TABLE public.subscription_requests
  DROP CONSTRAINT IF EXISTS subscription_requests_status_check;

ALTER TABLE public.subscription_requests
  ADD CONSTRAINT subscription_requests_status_check
  CHECK (status IN ('pending', 'under_review', 'more_info_required', 'approved', 'rejected'));

-- 3. Covering FK indexes for new refunded_by references
CREATE INDEX IF NOT EXISTS idx_payments_refunded_by
  ON public.payments (refunded_by)
  WHERE refunded_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_article_payments_refunded_by
  ON public.article_payments (refunded_by)
  WHERE refunded_by IS NOT NULL;

-- 4. Seed non-secret Dual Payment Gateway configuration defaults in admin_settings
INSERT INTO public.admin_settings (setting_key, setting_value, is_public)
VALUES (
  'payment_gateway_config',
  '{"manual_enabled": true, "razorpay_enabled": false, "tax_percent": 0}'::JSONB,
  TRUE
)
ON CONFLICT (setting_key) DO NOTHING;

-- 5. Keep existing Razorpay settlement RPC signatures intact while recording gateway_status & timestamps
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
      gateway_status = 'captured',
      payment_method = COALESCE(p_method, payment_method),
      paid_at = v_now,
      reconciled_at = v_now,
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
      'profileId', v_payment.profile_id,
      'userId', v_payment.user_id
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

  IF v_cfg IS NULL OR v_cfg = '{}'::jsonb THEN
    SELECT setting_value INTO v_cfg
    FROM public.admin_settings
    WHERE setting_key = 'article_monetization_config';
    v_validity_days := GREATEST(1, COALESCE((v_cfg->>'author_plan_validity_days')::INTEGER, 365));
    v_quota_bytes := COALESCE((v_cfg->>'max_author_storage_bytes')::BIGINT, 524288000);
  ELSE
    v_validity_days := GREATEST(1, COALESCE((v_cfg->>'validity_days')::INTEGER, 365));
    v_quota_bytes := COALESCE((v_cfg->>'max_premium_storage_bytes')::BIGINT, 524288000);
  END IF;

  v_max_imgs := GREATEST(1, COALESCE((v_cfg->>'max_images_per_article')::INTEGER, 10));
  v_max_img_bytes := GREATEST(1024, COALESCE((v_cfg->>'max_image_size_bytes')::BIGINT, 5242880));

  v_plan_name := CASE v_art_pay.plan_code
    WHEN 'business_premium_annual' THEN 'Business Premium (Annual)'
    WHEN 'individual_premium_annual' THEN 'Individual Premium (Annual)'
    ELSE 'Author Media & Photo Annual Plan'
  END;

  v_ends_at := v_now + pg_catalog.make_interval(days => v_validity_days);

  UPDATE public.article_payments
  SET
    razorpay_payment_id = COALESCE(NULLIF(p_payment_id, ''), razorpay_payment_id),
    status = 'paid',
    gateway_status = 'captured',
    payment_method = COALESCE(p_method, payment_method),
    paid_at = v_now,
    reconciled_at = v_now,
    updated_at = v_now
  WHERE id = v_art_pay.id;

  INSERT INTO public.article_subscriptions (
    user_id, payment_id, plan_code, plan_name, status,
    storage_quota_bytes, max_images_per_article, max_image_size_bytes,
    starts_at, ends_at, grant_source
  )
  VALUES (
    v_art_pay.user_id, v_art_pay.id, v_art_pay.plan_code, v_plan_name, 'active',
    v_quota_bytes, v_max_imgs, v_max_img_bytes,
    v_now, v_ends_at, 'razorpay'
  )
  ON CONFLICT (payment_id) WHERE payment_id IS NOT NULL DO NOTHING;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'captured',
    'scope', 'article',
    'paymentId', v_art_pay.id,
    'userId', v_art_pay.user_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.process_razorpay_payment_failed(
  p_order_id TEXT,
  p_failure_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_payment RECORD;
  v_art_pay RECORD;
  v_now TIMESTAMPTZ := pg_catalog.now();
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_payment.status <> 'pending' THEN
      RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_pending', 'scope', 'profile', 'paymentId', v_payment.id);
    END IF;

    UPDATE public.payments
    SET
      status = 'failed',
      gateway_status = 'failed',
      failure_reason = COALESCE(NULLIF(p_failure_reason, ''), 'Payment failed'),
      updated_at = v_now
    WHERE id = v_payment.id;

    UPDATE public.profiles
    SET
      payment_status = 'failed',
      updated_at = v_now
    WHERE id = v_payment.profile_id
      AND payment_status <> 'paid';

    RETURN pg_catalog.jsonb_build_object(
      'status', 'failed_recorded',
      'scope', 'profile',
      'paymentId', v_payment.id,
      'profileId', v_payment.profile_id,
      'userId', v_payment.user_id
    );
  END IF;

  SELECT * INTO v_art_pay
  FROM public.article_payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_order');
  END IF;

  IF v_art_pay.status <> 'pending' THEN
    RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_pending', 'scope', 'article', 'paymentId', v_art_pay.id);
  END IF;

  UPDATE public.article_payments
  SET
    status = 'failed',
    gateway_status = 'failed',
    failure_reason = COALESCE(NULLIF(p_failure_reason, ''), 'Payment failed'),
    updated_at = v_now
  WHERE id = v_art_pay.id;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'failed_recorded',
    'scope', 'article',
    'paymentId', v_art_pay.id,
    'userId', v_art_pay.user_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.process_razorpay_payment_refunded(
  p_payment_id TEXT,
  p_refund_id TEXT,
  p_refund_amount_paise BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_payment RECORD;
  v_art_pay RECORD;
  v_refund_amount BIGINT;
  v_is_full BOOLEAN;
  v_now TIMESTAMPTZ := pg_catalog.now();
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_payment_id = p_payment_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_payment.status NOT IN ('paid', 'refunded') THEN
      RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_paid', 'scope', 'profile', 'paymentId', v_payment.id);
    END IF;

    v_refund_amount := COALESCE(p_refund_amount_paise, v_payment.amount_paise);
    IF v_refund_amount < 0 OR v_refund_amount > v_payment.amount_paise THEN
      RAISE EXCEPTION 'Refund amount exceeds original paid amount' USING ERRCODE = '22023';
    END IF;

    v_is_full := v_refund_amount >= v_payment.amount_paise;

    UPDATE public.payments
    SET
      status = 'refunded',
      gateway_status = 'refunded',
      refund_id = COALESCE(NULLIF(p_refund_id, ''), refund_id),
      refund_amount_paise = v_refund_amount,
      refunded_at = COALESCE(refunded_at, v_now),
      updated_at = v_now
    WHERE id = v_payment.id;

    IF v_is_full THEN
      UPDATE public.subscriptions
      SET
        status = 'cancelled',
        cancelled_at = v_now,
        updated_at = v_now
      WHERE payment_id = v_payment.id
        AND status IN ('active', 'expiring');
    END IF;

    UPDATE public.profiles
    SET
      payment_status = 'refunded',
      subscription_status = CASE WHEN v_is_full THEN 'cancelled'::public.subscription_status_type ELSE subscription_status END,
      updated_at = v_now
    WHERE id = v_payment.profile_id;

    RETURN pg_catalog.jsonb_build_object(
      'status', 'refunded',
      'scope', 'profile',
      'paymentId', v_payment.id,
      'profileId', v_payment.profile_id,
      'userId', v_payment.user_id,
      'isFullRefund', v_is_full
    );
  END IF;

  SELECT * INTO v_art_pay
  FROM public.article_payments
  WHERE razorpay_payment_id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_payment');
  END IF;

  IF v_art_pay.status NOT IN ('paid', 'refunded') THEN
    RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_paid', 'scope', 'article', 'paymentId', v_art_pay.id);
  END IF;

  v_refund_amount := COALESCE(p_refund_amount_paise, v_art_pay.amount_paise);
  IF v_refund_amount < 0 OR v_refund_amount > v_art_pay.amount_paise THEN
    RAISE EXCEPTION 'Refund amount exceeds original paid account amount' USING ERRCODE = '22023';
  END IF;

  v_is_full := v_refund_amount >= v_art_pay.amount_paise;

  UPDATE public.article_payments
  SET
    status = 'refunded',
    gateway_status = 'refunded',
    refund_id = COALESCE(NULLIF(p_refund_id, ''), refund_id),
    refund_amount_paise = v_refund_amount,
    refunded_at = COALESCE(refunded_at, v_now),
    updated_at = v_now
  WHERE id = v_art_pay.id;

  IF v_is_full THEN
    UPDATE public.article_subscriptions
    SET
      status = 'cancelled',
      cancelled_at = v_now,
      updated_at = v_now
    WHERE payment_id = v_art_pay.id
      AND status IN ('active', 'expiring');
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'refunded',
    'scope', 'article',
    'paymentId', v_art_pay.id,
    'userId', v_art_pay.user_id,
    'isFullRefund', v_is_full
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) TO service_role;
