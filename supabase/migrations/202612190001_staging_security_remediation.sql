-- =============================================================================
-- BizNexpedia Forward-Only Security Remediation Migration (Staging / Production)
-- Fixes:
--   F-03: verification_documents INSERT RLS tautology (vr.profile_id shadowing)
--   F-04: payment_webhook_events processing states, retry reclamation & atomic
--         transactional Razorpay payment state transitions
--   F-02: Distributed serverless rate limiting storage + atomic RPC
--   Default privilege / SECURITY DEFINER lockdown for all new objects
--
-- IMPORTANT: Forward-only migration. Never edit already-applied migrations.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. F-03: FIX verification_documents INSERT POLICY
--    Previous policy used unqualified `profile_id` inside `verification_requests vr`
--    subquery, which PostgreSQL resolved as `vr.profile_id = vr.profile_id`.
--    Qualify explicitly against `public.verification_documents.profile_id` and
--    enforce active profile ownership on `public.profiles`.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users insert own verification docs" ON public.verification_documents;

CREATE POLICY "Users insert own verification docs"
  ON public.verification_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND storage_bucket = 'verification-documents'
    AND pg_catalog.strpos(storage_path, '..') = 0
    AND storage_path NOT LIKE '/%'
    AND pg_catalog.starts_with(
      storage_path,
      (SELECT auth.uid())::TEXT || '/' || public.verification_documents.profile_id::TEXT || '/verification/'
    )
    AND EXISTS (
      SELECT 1
      FROM public.verification_requests vr
      WHERE vr.id = public.verification_documents.verification_request_id
        AND vr.profile_id = public.verification_documents.profile_id
        AND vr.user_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = public.verification_documents.profile_id
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
    )
  );

-- -----------------------------------------------------------------------------
-- 2. F-04: RAZORPAY WEBHOOK PROCESSING STATES, RETRY CLAIM & ATOMIC SETTLEMENT
-- -----------------------------------------------------------------------------
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'processing',
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_attempted_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_payment_webhook_events_status'
  ) THEN
    ALTER TABLE public.payment_webhook_events
      ADD CONSTRAINT chk_payment_webhook_events_status
      CHECK (processing_status IN ('processing', 'processed', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_payment_webhook_events_attempts'
  ) THEN
    ALTER TABLE public.payment_webhook_events
      ADD CONSTRAINT chk_payment_webhook_events_attempts
      CHECK (attempt_count >= 1);
  END IF;
END $$;

-- Backfill existing rows safely for live/staging parity
UPDATE public.payment_webhook_events
SET processing_status = CASE
  WHEN processed_at IS NOT NULL THEN 'processed'
  WHEN processing_error IS NOT NULL THEN 'failed'
  ELSE 'processing'
END
WHERE processing_status = 'processing'
  AND (processed_at IS NOT NULL OR processing_error IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_failed
  ON public.payment_webhook_events(last_attempted_at DESC)
  WHERE processing_status = 'failed';

-- Atomically claim a webhook event or reclaim a previously failed / stale processing attempt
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
  IF p_event_id IS NULL OR pg_catalog.length(pg_catalog.trim(p_event_id)) = 0 THEN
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
    COALESCE(NULLIF(pg_catalog.trim(p_event_type), ''), 'unknown'),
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

  -- Row already exists: atomically reclaim if failed OR if in-flight lock went stale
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

-- Atomically process payment.captured across payments, subscriptions, and profiles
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
  v_validity_days INTEGER := 365;
  v_plan_name TEXT := 'Standard Annual Plan';
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_ends_at TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_order');
  END IF;

  IF v_payment.status NOT IN ('pending', 'failed') THEN
    RETURN pg_catalog.jsonb_build_object('status', 'already_settled', 'paymentId', v_payment.id);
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
    profile_id,
    user_id,
    payment_id,
    plan_name,
    status,
    starts_at,
    ends_at
  )
  VALUES (
    v_payment.profile_id,
    v_payment.user_id,
    v_payment.id,
    v_plan_name,
    'active',
    v_now,
    v_ends_at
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
    'paymentId', v_payment.id,
    'profileId', v_payment.profile_id
  );
END;
$$;

-- Atomically process payment.failed without downgrading an already-paid profile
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
  v_now TIMESTAMPTZ := pg_catalog.now();
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_order');
  END IF;

  IF v_payment.status <> 'pending' THEN
    RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_pending', 'paymentId', v_payment.id);
  END IF;

  UPDATE public.payments
  SET
    status = 'failed',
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
    'paymentId', v_payment.id,
    'profileId', v_payment.profile_id,
    'userId', v_payment.user_id
  );
END;
$$;

-- Atomically process refund.processed across payments, subscriptions, and profiles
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
  v_refund_amount BIGINT;
  v_is_full BOOLEAN;
  v_now TIMESTAMPTZ := pg_catalog.now();
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_payment_id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'ignored_unknown_payment');
  END IF;

  IF v_payment.status <> 'paid' THEN
    RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_paid', 'paymentId', v_payment.id);
  END IF;

  v_refund_amount := COALESCE(p_refund_amount_paise, v_payment.amount_paise);
  IF v_refund_amount < 0 OR v_refund_amount > v_payment.amount_paise THEN
    RAISE EXCEPTION 'Refund amount exceeds original paid amount' USING ERRCODE = '22023';
  END IF;

  v_is_full := v_refund_amount >= v_payment.amount_paise;

  UPDATE public.payments
  SET
    status = 'refunded',
    refund_id = p_refund_id,
    refund_amount_paise = v_refund_amount,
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
    'paymentId', v_payment.id,
    'profileId', v_payment.profile_id,
    'isFullRefund', v_is_full
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_razorpay_webhook_event(TEXT, TEXT, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_razorpay_webhook_event(TEXT, TEXT, JSONB, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. F-02: DISTRIBUTED SERVERLESS RATE LIMITER TABLE & ATOMIC RPC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL CHECK (hit_count >= 0),
  window_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON public.rate_limit_buckets(window_expires_at);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limit_buckets TO service_role;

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
  IF p_key IS NULL OR pg_catalog.length(pg_catalog.trim(p_key)) = 0 THEN
    RAISE EXCEPTION 'Rate limit key cannot be empty' USING ERRCODE = '22023';
  END IF;

  -- Bounded opportunistic cleanup (~2% of calls) so expired rate limit rows never bloat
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
