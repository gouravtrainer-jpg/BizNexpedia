-- =============================================================================
-- BizNexpedia Article & Knowledge Publishing Expansion Migration (Phase 4)
-- File: 202612190002_articles_expansion.sql
--
-- Forward-only, non-destructive expansion preserving all 12 article tables
-- and all existing profile/payment/subscription tables & records.
--
-- Adds:
--   1. Subcategories, expanded categories, OG image, scheduling & Editor's Picks
--   2. Public author slugs, status/suspension lifecycle & author_applications
--   3. Paid Author Media Subscriptions (article_subscriptions, article_payments),
--      Razorpay multi-scope webhook settlement & atomic media quota reservation
--   4. Article media ledger (article_media) for <=10 images/article & <=500 MB
--   5. Article abuse reports (article_reports) & self-rating prevention triggers
--   6. Public author profile & popular authors SECURITY DEFINER RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TAXONOMY SUBCATEGORIES & EXPANDED KNOWLEDGE CATEGORIES
-- -----------------------------------------------------------------------------
ALTER TABLE public.article_categories
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.article_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_article_categories_parent
  ON public.article_categories(parent_id, sort_order)
  WHERE is_active = TRUE;

INSERT INTO public.article_categories (slug, name, description, sort_order, is_active, is_featured)
VALUES
  ('technology', 'Technology', 'Enterprise software, digital public infrastructure, cybersecurity, and engineering systems.', 6, TRUE, TRUE),
  ('artificial-intelligence', 'Artificial Intelligence', 'Applied AI, machine learning adoption, data science, and responsible automation in India.', 7, TRUE, TRUE),
  ('entrepreneurship', 'Entrepreneurship', 'Founder playbooks, boot-strapping, governance, and scaling ventures across Tier-1 to Tier-3 cities.', 8, TRUE, FALSE),
  ('education', 'Education', 'Skill development, EdTech transformation, university ecosystems, and employability insights.', 9, TRUE, FALSE),
  ('science', 'Science', 'Scientific breakthroughs, space tech, biotech, and deep-tech R&D initiatives.', 10, TRUE, FALSE),
  ('health-wellness', 'Health & Wellness', 'Public health, preventive medicine, hospital networks, and AYUSH & wellness innovation.', 11, TRUE, FALSE),
  ('finance', 'Finance', 'Capital markets, MSME credit, FinTech compliance, taxation, and corporate treasury.', 12, TRUE, TRUE),
  ('career-employment', 'Career & Employment', 'Workforce trends, leadership development, apprenticeships, and future-of-work research.', 13, TRUE, FALSE),
  ('startups', 'Startups', 'Venture funding, DPIIT ecosystems, product-market fit, and founder lessons.', 14, TRUE, TRUE),
  ('digital-marketing', 'Digital Marketing', 'Brand storytelling, vernacular commerce, B2B growth, and search discovery.', 15, TRUE, FALSE),
  ('agriculture', 'Agriculture', 'AgriTech, FPOs, supply-chain cold storage, sustainable farming, and rural enterprise.', 16, TRUE, FALSE),
  ('environment', 'Environment', 'Clean energy, ESG compliance, water stewardship, and climate resilience.', 17, TRUE, FALSE),
  ('society-culture', 'Society & Culture', 'Civic institutions, cultural heritage, social entrepreneurship, and urban transformation.', 18, TRUE, FALSE)
ON CONFLICT (slug) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. ARTICLES SCHEDULING, SUBCATEGORIES, OG IMAGE & EDITOR'S PICKS
-- -----------------------------------------------------------------------------
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS subcategory_id UUID REFERENCES public.article_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS og_image_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_scheduled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_editors_pick BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_editorial_action TEXT NOT NULL DEFAULT 'created';

CREATE INDEX IF NOT EXISTS idx_articles_scheduled
  ON public.articles(scheduled_for)
  WHERE is_scheduled = TRUE AND publication_status = 'unpublished' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_editors_pick
  ON public.articles(published_at DESC NULLS LAST)
  WHERE is_editors_pick = TRUE AND publication_status = 'published' AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. AUTHOR PROFILES, APPLICATIONS, SUSPENSION & PUBLIC SLUGS
-- -----------------------------------------------------------------------------
ALTER TABLE public.article_authors
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS writing_interests TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS areas_of_expertise TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS portfolio_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_article_authors_status'
  ) THEN
    ALTER TABLE public.article_authors
      ADD CONSTRAINT chk_article_authors_status
      CHECK (status IN ('pending', 'approved', 'more_info_required', 'rejected', 'suspended'));
  END IF;
END $$;

UPDATE public.article_authors
SET slug = pg_catalog.lower(
  pg_catalog.regexp_replace(
    pg_catalog.regexp_replace(COALESCE(NULLIF(display_name, ''), 'author'), '[^a-zA-Z0-9\s-]', '', 'g'),
    '\s+', '-', 'g'
  )
) || '-' || LEFT(id::TEXT, 6)
WHERE slug IS NULL OR pg_catalog.btrim(slug) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_article_authors_slug
  ON public.article_authors(slug)
  WHERE slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.author_applications (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  writing_interests TEXT NOT NULL DEFAULT '',
  areas_of_expertise TEXT NOT NULL DEFAULT '',
  short_bio TEXT NOT NULL DEFAULT '',
  portfolio_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'more_info_required', 'approved', 'rejected')),
  reviewer_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewer_notes TEXT NOT NULL DEFAULT '',
  more_info_request TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_author_applications_active_user
  ON public.author_applications(user_id)
  WHERE status IN ('pending', 'more_info_required');

CREATE INDEX IF NOT EXISTS idx_author_applications_status
  ON public.author_applications(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_author_applications_updated_at ON public.author_applications;
CREATE TRIGGER trg_author_applications_updated_at
  BEFORE UPDATE ON public.author_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.author_applications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.author_applications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.author_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.author_applications TO service_role;

CREATE POLICY "Users read own author applications or admins read all"
  ON public.author_applications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users submit own author application"
  ON public.author_applications FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
  );

CREATE POLICY "Users update pending application or admins moderate"
  ON public.author_applications FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (user_id = (SELECT auth.uid()) AND status IN ('pending', 'more_info_required'))
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      user_id = (SELECT auth.uid())
      AND status = 'pending'
      AND reviewer_id IS NULL
      AND reviewed_at IS NULL
    )
  );

-- Update is_approved_article_author() so suspended/unapproved status is enforced
CREATE OR REPLACE FUNCTION public.is_approved_article_author()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT (
        COALESCE((s.setting_value ->> 'allow_approved_authors')::BOOLEAN, FALSE)
        AND EXISTS (
          SELECT 1
          FROM public.article_authors aa
          WHERE aa.user_id = (SELECT auth.uid())
            AND aa.is_approved_author = TRUE
            AND aa.status = 'approved'
        )
      )
      FROM public.admin_settings s
      WHERE s.setting_key = 'article_module_config'
      LIMIT 1
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_approved_article_author() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_article_author() TO authenticated, service_role;

-- Update guard_article_privileged_columns() to also lock editor's picks & scheduling fields
CREATE OR REPLACE FUNCTION public.guard_article_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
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

-- -----------------------------------------------------------------------------
-- 4. PAID AUTHOR SUBSCRIPTIONS, PAYMENTS & MEDIA QUOTA LEDGER
--    Separate from directory profiles (`profiles` stays unaffected).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.article_payments (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  plan_code TEXT NOT NULL DEFAULT 'author_media_annual',
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  razorpay_signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status public.payment_status_type NOT NULL DEFAULT 'pending',
  payment_method TEXT,
  failure_reason TEXT,
  refund_id TEXT,
  refund_amount_paise BIGINT DEFAULT 0 CHECK (refund_amount_paise >= 0),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_article_payments_user
  ON public.article_payments(user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_article_payments_updated_at ON public.article_payments;
CREATE TRIGGER trg_article_payments_updated_at
  BEFORE UPDATE ON public.article_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.article_payments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.article_payments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.article_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.article_payments TO service_role;

CREATE POLICY "Users read own article payments or admins read all"
  ON public.article_payments FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.article_subscriptions (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.article_payments(id) ON DELETE SET NULL,
  plan_code TEXT NOT NULL DEFAULT 'author_media_annual',
  plan_name TEXT NOT NULL DEFAULT 'Author Media & Photo Annual Plan',
  status public.subscription_status_type NOT NULL DEFAULT 'active',
  storage_quota_bytes BIGINT NOT NULL DEFAULT 524288000 CHECK (storage_quota_bytes >= 0),
  max_images_per_article INTEGER NOT NULL DEFAULT 10 CHECK (max_images_per_article >= 1),
  max_image_size_bytes BIGINT NOT NULL DEFAULT 5242880 CHECK (max_image_size_bytes > 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  ends_at TIMESTAMPTZ NOT NULL,
  last_reminder_sent_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  expired_processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_article_subscriptions_unique_payment
  ON public.article_subscriptions(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_article_subscriptions_user_active
  ON public.article_subscriptions(user_id, ends_at DESC);

CREATE INDEX IF NOT EXISTS idx_article_subscriptions_expiry
  ON public.article_subscriptions(status, ends_at);

DROP TRIGGER IF EXISTS trg_article_subscriptions_updated_at ON public.article_subscriptions;
CREATE TRIGGER trg_article_subscriptions_updated_at
  BEFORE UPDATE ON public.article_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.article_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.article_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.article_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.article_subscriptions TO service_role;

CREATE POLICY "Users read own article subscriptions or admins read all"
  ON public.article_subscriptions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Article Media Ledger (tracks cover + inline images, alt, captions, sort order & quota usage)
CREATE TABLE IF NOT EXISTS public.article_media (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID REFERENCES public.articles(id) ON DELETE SET NULL,
  uploaded_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  media_role TEXT NOT NULL DEFAULT 'inline' CHECK (media_role IN ('cover', 'inline')),
  storage_bucket TEXT NOT NULL DEFAULT 'article-media',
  storage_path TEXT NOT NULL UNIQUE,
  public_url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_article_media_author_active
  ON public.article_media(uploaded_by)
  WHERE is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS idx_article_media_article_active
  ON public.article_media(article_id, sort_order)
  WHERE article_id IS NOT NULL AND is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_article_media_updated_at ON public.article_media;
CREATE TRIGGER trg_article_media_updated_at
  BEFORE UPDATE ON public.article_media
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.article_media ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.article_media FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.article_media TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.article_media TO service_role;

CREATE POLICY "Authors view own article media or editorial staff view all"
  ON public.article_media FOR SELECT TO authenticated
  USING (
    uploaded_by = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

-- Atomic concurrent storage & per-article image quota reservation RPC
CREATE OR REPLACE FUNCTION public.reserve_article_media_slot(
  p_user_id UUID,
  p_article_id UUID,
  p_media_role TEXT,
  p_storage_path TEXT,
  p_public_url TEXT,
  p_alt_text TEXT,
  p_caption TEXT,
  p_mime_type TEXT,
  p_file_size_bytes BIGINT,
  p_max_per_article INTEGER DEFAULT 10,
  p_max_storage_bytes BIGINT DEFAULT 524288000,
  p_bypass_quota BOOLEAN DEFAULT FALSE
)
RETURNS public.article_media
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_used_bytes BIGINT := 0;
  v_article_count INTEGER := 0;
  v_row public.article_media;
BEGIN
  IF p_user_id IS NULL OR p_file_size_bytes IS NULL OR p_file_size_bytes <= 0 THEN
    RAISE EXCEPTION 'Invalid media reservation parameters' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent uploads by the same author within this transaction
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('article_media:' || p_user_id::TEXT)
  );

  SELECT COALESCE(SUM(file_size_bytes), 0)::BIGINT
  INTO v_used_bytes
  FROM public.article_media
  WHERE uploaded_by = p_user_id
    AND is_deleted = FALSE;

  IF NOT COALESCE(p_bypass_quota, FALSE)
     AND (v_used_bytes + p_file_size_bytes) > GREATEST(1, COALESCE(p_max_storage_bytes, 524288000)) THEN
    RAISE EXCEPTION 'Author storage quota exceeded (500 MB limit)' USING ERRCODE = '22023';
  END IF;

  IF p_article_id IS NOT NULL THEN
    SELECT COUNT(*)::INTEGER
    INTO v_article_count
    FROM public.article_media
    WHERE article_id = p_article_id
      AND is_deleted = FALSE;

    IF NOT COALESCE(p_bypass_quota, FALSE)
       AND v_article_count >= GREATEST(1, COALESCE(p_max_per_article, 10)) THEN
      RAISE EXCEPTION 'Maximum image limit per article reached' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.article_media (
    article_id,
    uploaded_by,
    media_role,
    storage_bucket,
    storage_path,
    public_url,
    alt_text,
    caption,
    sort_order,
    mime_type,
    file_size_bytes
  )
  VALUES (
    p_article_id,
    p_user_id,
    COALESCE(NULLIF(p_media_role, ''), 'inline'),
    'article-media',
    p_storage_path,
    p_public_url,
    COALESCE(p_alt_text, ''),
    COALESCE(p_caption, ''),
    v_article_count + 1,
    p_mime_type,
    p_file_size_bytes
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_article_media_slot(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, INTEGER, BIGINT, BOOLEAN
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_article_media_slot(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, INTEGER, BIGINT, BOOLEAN
) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. EXTEND RAZORPAY WEBHOOK SETTLEMENT RPCs FOR ARTICLE PAYMENTS
--    Checks public.payments first; if absent, atomically settles article_payments.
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

  -- Fallback: check article_payments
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
    RAISE EXCEPTION 'Currency mismatch against server article payment order' USING ERRCODE = '22023';
  END IF;

  IF p_amount_paise IS NOT NULL AND p_amount_paise <> v_art_pay.amount_paise THEN
    RAISE EXCEPTION 'Captured amount mismatch against server article payment order' USING ERRCODE = '22023';
  END IF;

  UPDATE public.article_payments
  SET
    razorpay_payment_id = COALESCE(NULLIF(p_payment_id, ''), razorpay_payment_id),
    status = 'paid',
    payment_method = COALESCE(p_method, payment_method),
    paid_at = v_now,
    updated_at = v_now
  WHERE id = v_art_pay.id;

  SELECT setting_value INTO v_cfg
  FROM public.admin_settings
  WHERE setting_key = 'article_monetization_config'
  LIMIT 1;

  v_validity_days := GREATEST(1, COALESCE((v_cfg ->> 'author_plan_validity_days')::INTEGER, 365));
  v_quota_bytes := GREATEST(1048576, COALESCE((v_cfg ->> 'max_author_storage_bytes')::BIGINT, 524288000));
  v_max_imgs := GREATEST(1, COALESCE((v_cfg ->> 'max_images_per_article')::INTEGER, 10));
  v_max_img_bytes := GREATEST(102400, COALESCE((v_cfg ->> 'max_image_size_bytes')::BIGINT, 5242880));
  v_ends_at := v_now + pg_catalog.make_interval(days => v_validity_days);

  INSERT INTO public.article_subscriptions (
    user_id, payment_id, plan_code, plan_name, status,
    storage_quota_bytes, max_images_per_article, max_image_size_bytes,
    starts_at, ends_at
  )
  VALUES (
    v_art_pay.user_id, v_art_pay.id, v_art_pay.plan_code, 'Author Media & Photo Annual Plan', 'active',
    v_quota_bytes, v_max_imgs, v_max_img_bytes,
    v_now, v_ends_at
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
    IF v_payment.status <> 'paid' THEN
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
      'scope', 'profile',
      'paymentId', v_payment.id,
      'profileId', v_payment.profile_id,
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

  IF v_art_pay.status <> 'paid' THEN
    RETURN pg_catalog.jsonb_build_object('status', 'skipped_non_paid', 'scope', 'article', 'paymentId', v_art_pay.id);
  END IF;

  v_refund_amount := COALESCE(p_refund_amount_paise, v_art_pay.amount_paise);
  IF v_refund_amount < 0 OR v_refund_amount > v_art_pay.amount_paise THEN
    RAISE EXCEPTION 'Refund amount exceeds original paid article amount' USING ERRCODE = '22023';
  END IF;

  v_is_full := v_refund_amount >= v_art_pay.amount_paise;

  UPDATE public.article_payments
  SET
    status = 'refunded',
    refund_id = p_refund_id,
    refund_amount_paise = v_refund_amount,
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

REVOKE ALL ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_captured(TEXT, TEXT, TEXT, BIGINT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_failed(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_razorpay_payment_refunded(TEXT, TEXT, BIGINT) TO service_role;

-- -----------------------------------------------------------------------------
-- 6. ARTICLE REPORTS, SELF-RATING PREVENTION & MONETIZATION SETTINGS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.article_reports (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  reporter_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (article_id, reporter_user_id)
);

CREATE INDEX IF NOT EXISTS idx_article_reports_status
  ON public.article_reports(status, created_at DESC);

ALTER TABLE public.article_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.article_reports FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.article_reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.article_reports TO service_role;

CREATE POLICY "Authenticated report published articles"
  ON public.article_reports FOR INSERT TO authenticated
  WITH CHECK (
    reporter_user_id = (SELECT auth.uid())
    AND status = 'open'
    AND reviewed_by IS NULL
    AND (SELECT public.is_published_article(article_id))
  );

CREATE POLICY "Users read own article reports or admins read all"
  ON public.article_reports FOR SELECT TO authenticated
  USING (reporter_user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Prevent article authors from rating or reviewing their own articles
CREATE OR REPLACE FUNCTION public.prevent_self_article_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.articles a
    WHERE a.id = NEW.article_id
      AND a.author_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Authors cannot rate or review their own articles' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_self_article_rating() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_self_article_rating ON public.article_ratings;
CREATE TRIGGER trg_prevent_self_article_rating
  BEFORE INSERT OR UPDATE ON public.article_ratings
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_article_rating();

DROP TRIGGER IF EXISTS trg_prevent_self_article_review ON public.article_reviews;
CREATE TRIGGER trg_prevent_self_article_review
  BEFORE INSERT OR UPDATE ON public.article_reviews
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_article_rating();

-- Default Article Monetization & Media Quota Configuration
INSERT INTO public.admin_settings (setting_key, setting_value, description, is_public)
VALUES (
  'article_monetization_config',
  '{
    "author_plan_enabled": true,
    "author_plan_amount_paise": 149900,
    "author_plan_validity_days": 365,
    "grace_period_days": 7,
    "max_images_per_article": 10,
    "max_image_size_bytes": 5242880,
    "max_author_storage_bytes": 524288000,
    "require_paid_for_author_uploads": true
  }'::jsonb,
  'Controls Author Media Plan pricing (INR paise), grace period, and article photo quota limits',
  TRUE
)
ON CONFLICT (setting_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 7. UPDATED PUBLIC DISCOVERY & AUTHOR PROFILE RPCs (BACKWARDS COMPATIBLE)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_articles(
  p_query TEXT DEFAULT NULL,
  p_category_slug TEXT DEFAULT NULL,
  p_tag_slug TEXT DEFAULT NULL,
  p_featured_only BOOLEAN DEFAULT FALSE,
  p_sort TEXT DEFAULT 'recent',
  p_limit INTEGER DEFAULT 12,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  title TEXT,
  subtitle TEXT,
  summary TEXT,
  cover_image_url TEXT,
  category_id UUID,
  estimated_reading_minutes INTEGER,
  is_featured BOOLEAN,
  featured_rank INTEGER,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  view_count INTEGER,
  rating_average NUMERIC,
  rating_count INTEGER,
  review_count INTEGER,
  comment_count INTEGER,
  category_json JSONB,
  author_json JSONB,
  tags_json JSONB,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH filtered AS (
    SELECT
      a.id,
      a.slug,
      a.title,
      a.subtitle,
      a.summary,
      a.cover_image_url,
      a.category_id,
      a.estimated_reading_minutes,
      a.is_featured,
      a.featured_rank,
      a.published_at,
      a.updated_at,
      a.view_count,
      a.rating_average,
      a.rating_count,
      a.review_count,
      a.comment_count,
      CASE
        WHEN c.id IS NOT NULL THEN pg_catalog.jsonb_build_object(
          'id', c.id,
          'slug', c.slug,
          'name', c.name,
          'is_editors_pick', a.is_editors_pick,
          'subcategory', CASE
            WHEN sc.id IS NOT NULL THEN pg_catalog.jsonb_build_object('id', sc.id, 'slug', sc.slug, 'name', sc.name)
            ELSE NULL
          END
        )
        ELSE pg_catalog.jsonb_build_object('id', NULL, 'slug', NULL, 'name', NULL, 'is_editors_pick', a.is_editors_pick)
      END AS category_json,
      pg_catalog.jsonb_build_object(
        'display_name', COALESCE(aa.display_name, up.full_name, 'BizNexpedia Editorial'),
        'credentials', COALESCE(aa.credentials, ''),
        'avatar_url', COALESCE(NULLIF(aa.avatar_url, ''), up.avatar_url, ''),
        'slug', COALESCE(aa.slug, '')
      ) AS author_json,
      COALESCE(
        (
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name) ORDER BY t.name)
          FROM public.article_tag_relations atr
          INNER JOIN public.article_tags t ON t.id = atr.tag_id
          WHERE atr.article_id = a.id
        ),
        '[]'::jsonb
      ) AS tags_json
    FROM public.articles a
    LEFT JOIN public.article_categories c ON c.id = a.category_id AND c.is_active = TRUE
    LEFT JOIN public.article_categories sc ON sc.id = a.subcategory_id AND sc.is_active = TRUE
    LEFT JOIN public.article_authors aa ON aa.id = a.author_profile_id
    LEFT JOIN public.user_profiles up ON up.id = a.author_id
    WHERE a.publication_status = 'published'::public.publication_status_type
      AND a.deleted_at IS NULL
      AND (
        p_category_slug IS NULL OR p_category_slug = '' OR p_category_slug = 'all'
        OR c.slug = p_category_slug OR sc.slug = p_category_slug
      )
      AND (
        p_tag_slug IS NULL OR p_tag_slug = ''
        OR EXISTS (
          SELECT 1
          FROM public.article_tag_relations atr2
          INNER JOIN public.article_tags t2 ON t2.id = atr2.tag_id
          WHERE atr2.article_id = a.id AND t2.slug = p_tag_slug
        )
      )
      AND (NOT COALESCE(p_featured_only, FALSE) OR a.is_featured = TRUE)
      AND (
        p_query IS NULL OR pg_catalog.btrim(p_query) = ''
        OR a.search_vector @@ pg_catalog.websearch_to_tsquery('english', pg_catalog.btrim(p_query))
        OR a.title ILIKE '%' || pg_catalog.btrim(p_query) || '%'
        OR a.summary ILIKE '%' || pg_catalog.btrim(p_query) || '%'
      )
  )
  SELECT
    f.*,
    COUNT(*) OVER()::BIGINT AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'featured_rank' THEN f.featured_rank END ASC NULLS LAST,
    CASE WHEN p_sort = 'popular' THEN f.view_count END DESC,
    CASE WHEN p_sort = 'top_rated' THEN f.rating_average END DESC,
    CASE WHEN p_sort = 'featured_first' THEN f.is_featured END DESC,
    f.published_at DESC NULLS LAST,
    f.updated_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 500)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_public_articles(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_articles(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_article_by_slug(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  title TEXT,
  subtitle TEXT,
  summary TEXT,
  content_html TEXT,
  cover_image_url TEXT,
  category_id UUID,
  references_json JSONB,
  estimated_reading_minutes INTEGER,
  is_featured BOOLEAN,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  view_count INTEGER,
  rating_average NUMERIC,
  rating_count INTEGER,
  review_count INTEGER,
  comment_count INTEGER,
  seo_title TEXT,
  seo_description TEXT,
  category_json JSONB,
  author_json JSONB,
  tags_json JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    a.id,
    a.slug,
    a.title,
    a.subtitle,
    a.summary,
    a.content_html,
    a.cover_image_url,
    a.category_id,
    a.references_json,
    a.estimated_reading_minutes,
    a.is_featured,
    a.published_at,
    a.updated_at,
    a.view_count,
    a.rating_average,
    a.rating_count,
    a.review_count,
    a.comment_count,
    a.seo_title,
    a.seo_description,
    CASE
      WHEN c.id IS NOT NULL THEN pg_catalog.jsonb_build_object(
        'id', c.id,
        'slug', c.slug,
        'name', c.name,
        'is_editors_pick', a.is_editors_pick,
        'og_image_url', COALESCE(NULLIF(a.og_image_url, ''), a.cover_image_url),
        'subcategory', CASE
          WHEN sc.id IS NOT NULL THEN pg_catalog.jsonb_build_object('id', sc.id, 'slug', sc.slug, 'name', sc.name)
          ELSE NULL
        END
      )
      ELSE NULL
    END AS category_json,
    pg_catalog.jsonb_build_object(
      'display_name', COALESCE(aa.display_name, up.full_name, 'BizNexpedia Editorial'),
      'credentials', COALESCE(aa.credentials, ''),
      'bio', COALESCE(aa.bio, ''),
      'avatar_url', COALESCE(NULLIF(aa.avatar_url, ''), up.avatar_url, ''),
      'slug', COALESCE(aa.slug, '')
    ) AS author_json,
    COALESCE(
      (
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name) ORDER BY t.name)
        FROM public.article_tag_relations atr
        INNER JOIN public.article_tags t ON t.id = atr.tag_id
        WHERE atr.article_id = a.id
      ),
      '[]'::jsonb
    ) AS tags_json
  FROM public.articles a
  LEFT JOIN public.article_categories c ON c.id = a.category_id AND c.is_active = TRUE
  LEFT JOIN public.article_categories sc ON sc.id = a.subcategory_id AND sc.is_active = TRUE
  LEFT JOIN public.article_authors aa ON aa.id = a.author_profile_id
  LEFT JOIN public.user_profiles up ON up.id = a.author_id
  WHERE a.slug = p_slug
    AND a.publication_status = 'published'::public.publication_status_type
    AND a.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_article_by_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_by_slug(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_popular_article_authors(p_limit INTEGER DEFAULT 6)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  display_name TEXT,
  credentials TEXT,
  bio TEXT,
  avatar_url TEXT,
  areas_of_expertise TEXT,
  published_count BIGINT,
  total_views BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    aa.id,
    aa.slug,
    aa.display_name,
    aa.credentials,
    aa.bio,
    aa.avatar_url,
    aa.areas_of_expertise,
    COUNT(a.id)::BIGINT AS published_count,
    COALESCE(SUM(a.view_count), 0)::BIGINT AS total_views
  FROM public.article_authors aa
  INNER JOIN public.articles a
    ON (a.author_profile_id = aa.id OR a.author_id = aa.user_id)
    AND a.publication_status = 'published'::public.publication_status_type
    AND a.deleted_at IS NULL
  WHERE aa.is_approved_author = TRUE
    AND aa.status = 'approved'
    AND aa.slug IS NOT NULL
  GROUP BY aa.id, aa.slug, aa.display_name, aa.credentials, aa.bio, aa.avatar_url, aa.areas_of_expertise
  ORDER BY total_views DESC, published_count DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 6), 1), 24);
$$;

REVOKE ALL ON FUNCTION public.get_popular_article_authors(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_popular_article_authors(INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_author_profile(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  display_name TEXT,
  credentials TEXT,
  bio TEXT,
  avatar_url TEXT,
  writing_interests TEXT,
  areas_of_expertise TEXT,
  portfolio_urls JSONB,
  published_count BIGINT,
  total_views BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    aa.id,
    aa.slug,
    aa.display_name,
    aa.credentials,
    aa.bio,
    aa.avatar_url,
    aa.writing_interests,
    aa.areas_of_expertise,
    aa.portfolio_urls,
    COUNT(a.id)::BIGINT AS published_count,
    COALESCE(SUM(a.view_count), 0)::BIGINT AS total_views
  FROM public.article_authors aa
  LEFT JOIN public.articles a
    ON (a.author_profile_id = aa.id OR a.author_id = aa.user_id)
    AND a.publication_status = 'published'::public.publication_status_type
    AND a.deleted_at IS NULL
  WHERE aa.slug = p_slug
    AND aa.is_approved_author = TRUE
    AND aa.status = 'approved'
  GROUP BY aa.id, aa.slug, aa.display_name, aa.credentials, aa.bio, aa.avatar_url, aa.writing_interests, aa.areas_of_expertise, aa.portfolio_urls
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_author_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_author_profile(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_articles_by_author(
  p_author_slug TEXT,
  p_limit INTEGER DEFAULT 12,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  title TEXT,
  subtitle TEXT,
  summary TEXT,
  cover_image_url TEXT,
  category_id UUID,
  estimated_reading_minutes INTEGER,
  is_featured BOOLEAN,
  featured_rank INTEGER,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  view_count INTEGER,
  rating_average NUMERIC,
  rating_count INTEGER,
  review_count INTEGER,
  comment_count INTEGER,
  category_json JSONB,
  author_json JSONB,
  tags_json JSONB,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH filtered AS (
    SELECT
      a.id,
      a.slug,
      a.title,
      a.subtitle,
      a.summary,
      a.cover_image_url,
      a.category_id,
      a.estimated_reading_minutes,
      a.is_featured,
      a.featured_rank,
      a.published_at,
      a.updated_at,
      a.view_count,
      a.rating_average,
      a.rating_count,
      a.review_count,
      a.comment_count,
      CASE
        WHEN c.id IS NOT NULL THEN pg_catalog.jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name)
        ELSE NULL
      END AS category_json,
      pg_catalog.jsonb_build_object(
        'display_name', COALESCE(aa.display_name, up.full_name, 'BizNexpedia Editorial'),
        'credentials', COALESCE(aa.credentials, ''),
        'avatar_url', COALESCE(NULLIF(aa.avatar_url, ''), up.avatar_url, ''),
        'slug', COALESCE(aa.slug, '')
      ) AS author_json,
      COALESCE(
        (
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name) ORDER BY t.name)
          FROM public.article_tag_relations atr
          INNER JOIN public.article_tags t ON t.id = atr.tag_id
          WHERE atr.article_id = a.id
        ),
        '[]'::jsonb
      ) AS tags_json
    FROM public.articles a
    INNER JOIN public.article_authors aa
      ON (aa.id = a.author_profile_id OR aa.user_id = a.author_id)
      AND aa.slug = p_author_slug
      AND aa.is_approved_author = TRUE
      AND aa.status = 'approved'
    LEFT JOIN public.article_categories c ON c.id = a.category_id AND c.is_active = TRUE
    LEFT JOIN public.user_profiles up ON up.id = a.author_id
    WHERE a.publication_status = 'published'::public.publication_status_type
      AND a.deleted_at IS NULL
  )
  SELECT
    f.*,
    COUNT(*) OVER()::BIGINT AS total_count
  FROM filtered f
  ORDER BY f.published_at DESC NULLS LAST, f.updated_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_public_articles_by_author(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_articles_by_author(TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

-- Entitlement helper & tightened Storage RLS for article-media
CREATE OR REPLACE FUNCTION public.has_article_upload_entitlement()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_cfg JSONB := '{}'::jsonb;
  v_require_paid BOOLEAN := TRUE;
  v_grace_days INTEGER := 7;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF public.is_editorial_staff() THEN
    RETURN TRUE;
  END IF;

  IF NOT public.is_approved_article_author() THEN
    RETURN FALSE;
  END IF;

  SELECT setting_value INTO v_cfg
  FROM public.admin_settings
  WHERE setting_key = 'article_monetization_config'
  LIMIT 1;

  v_require_paid := COALESCE((v_cfg ->> 'require_paid_for_author_uploads')::BOOLEAN, TRUE);
  IF NOT v_require_paid THEN
    RETURN TRUE;
  END IF;

  v_grace_days := GREATEST(0, COALESCE((v_cfg ->> 'grace_period_days')::INTEGER, 7));

  RETURN EXISTS (
    SELECT 1
    FROM public.article_subscriptions s
    WHERE s.user_id = v_uid
      AND s.status IN ('active'::public.subscription_status_type, 'expiring'::public.subscription_status_type)
      AND (s.ends_at + pg_catalog.make_interval(days => v_grace_days)) >= pg_catalog.now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_article_upload_entitlement() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_article_upload_entitlement() TO authenticated, service_role;

DROP POLICY IF EXISTS "Authorized authors upload article-media" ON storage.objects;
CREATE POLICY "Authorized authors upload article-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'article-media'
    AND (SELECT public.has_article_upload_entitlement())
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND (storage.foldername(name))[2] = 'articles'
  );
