-- =============================================================================
-- BizNexpedia Initial Database Schema Migration
-- File: 202612170001_initial_schema.sql
-- Notes:
--   * All timestamps stored in UTC (TIMESTAMPTZ); displayed in Asia/Kolkata.
--   * All currency amounts stored as integer paise (BIGINT).
--   * Five independent profile status dimensions enforced via ENUMs + triggers.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. ENUM TYPES (5 Independent Status Dimensions + Roles)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('contributor', 'editor', 'admin', 'super_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.editorial_status_type AS ENUM (
    'draft',
    'submitted',
    'under_review',
    'changes_requested',
    'approved',
    'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.publication_status_type AS ENUM (
    'unpublished',
    'published',
    'suspended',
    'archived'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status_type AS ENUM (
    'not_required',
    'pending',
    'paid',
    'failed',
    'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.verification_status_type AS ENUM (
    'not_requested',
    'pending',
    'verified',
    'rejected',
    'more_info_required'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status_type AS ENUM (
    'not_applicable',
    'active',
    'expiring',
    'expired',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 2. UTILITY FUNCTIONS & SEQUENCE
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.biznex_id_seq START WITH 1001 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. IDENTITY & ACCESS TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone_country_code TEXT NOT NULL DEFAULT '+91',
  phone_number TEXT,
  city TEXT,
  state TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'contributor',
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);

-- -----------------------------------------------------------------------------
-- 4. CATEGORY SCHEMA ENGINE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  singular_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'Building2',
  id_prefix TEXT NOT NULL UNIQUE,
  is_paid_required BOOLEAN NOT NULL DEFAULT FALSE,
  default_plan_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (default_plan_amount_paise >= 0),
  validity_days INTEGER NOT NULL DEFAULT 365 CHECK (validity_days > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.category_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL CHECK (
    field_type IN (
      'text', 'textarea', 'number', 'select', 'multiselect',
      'url', 'email', 'phone', 'date', 'year', 'tags', 'boolean'
    )
  ),
  placeholder TEXT,
  help_text TEXT,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  section_group TEXT NOT NULL DEFAULT 'details',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, field_key)
);

CREATE INDEX IF NOT EXISTS idx_category_fields_cat_order ON public.category_fields(category_id, sort_order);

-- -----------------------------------------------------------------------------
-- 5. PROFILES & CONTENT TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  biznex_id TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  owner_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,

  display_name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  overview TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  primary_industry_or_role TEXT NOT NULL DEFAULT '',
  established_year INTEGER CHECK (established_year IS NULL OR (established_year >= 1000 AND established_year <= 2100)),

  -- India-first location & contact (extensible internationally)
  address_line1 TEXT DEFAULT '',
  address_line2 TEXT DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pin_code TEXT DEFAULT '',
  country TEXT NOT NULL DEFAULT 'India',

  public_email TEXT DEFAULT '',
  public_phone_country_code TEXT NOT NULL DEFAULT '+91',
  public_phone TEXT DEFAULT '',
  website_url TEXT DEFAULT '',
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb,

  logo_url TEXT DEFAULT '',
  cover_url TEXT DEFAULT '',

  -- Five independent status dimensions
  editorial_status public.editorial_status_type NOT NULL DEFAULT 'draft',
  publication_status public.publication_status_type NOT NULL DEFAULT 'unpublished',
  payment_status public.payment_status_type NOT NULL DEFAULT 'not_required',
  verification_status public.verification_status_type NOT NULL DEFAULT 'not_requested',
  subscription_status public.subscription_status_type NOT NULL DEFAULT 'not_applicable',

  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  featured_rank INTEGER,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rejected_reason TEXT,
  suspended_reason TEXT,

  view_count BIGINT NOT NULL DEFAULT 0,
  contact_click_count BIGINT NOT NULL DEFAULT 0,

  seo_title TEXT DEFAULT '',
  seo_description TEXT DEFAULT '',
  search_vector TSVECTOR,

  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Publishing invariant: published profiles must be editorially approved
  CONSTRAINT chk_published_requires_approved CHECK (
    publication_status <> 'published' OR editorial_status = 'approved'
  ),
  -- Soft-deleted profiles must never remain published
  CONSTRAINT chk_deleted_not_published CHECK (
    deleted_at IS NULL OR publication_status <> 'published'
  )
);

CREATE INDEX IF NOT EXISTS idx_profiles_owner ON public.profiles(owner_user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_public_discovery ON public.profiles(publication_status, category_id, state, city)
  WHERE publication_status = 'published' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_editorial_status ON public.profiles(editorial_status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_search_vector ON public.profiles USING GIN(search_vector);

CREATE TABLE IF NOT EXISTS public.profile_field_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  field_id UUID NOT NULL REFERENCES public.category_fields(id) ON DELETE CASCADE,
  value_text TEXT,
  value_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, field_id)
);

CREATE INDEX IF NOT EXISTS idx_profile_field_values_profile ON public.profile_field_values(profile_id);

CREATE TABLE IF NOT EXISTS public.profile_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  section_type TEXT NOT NULL DEFAULT 'custom',
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_sections_profile ON public.profile_sections(profile_id, sort_order);

CREATE TABLE IF NOT EXISTS public.profile_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('logo', 'cover', 'gallery')),
  storage_bucket TEXT NOT NULL DEFAULT 'profile-media',
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  caption TEXT DEFAULT '',
  alt_text TEXT DEFAULT '',
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  uploaded_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_media_profile ON public.profile_media(profile_id, sort_order);

CREATE TABLE IF NOT EXISTS public.profile_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  snapshot_json JSONB NOT NULL,
  reason TEXT NOT NULL DEFAULT 'submission',
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_profile_revisions_profile ON public.profile_revisions(profile_id, revision_number DESC);

-- -----------------------------------------------------------------------------
-- 6. EDITORIAL WORKFLOW & SUBMISSION HISTORY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  revision_id UUID REFERENCES public.profile_revisions(id) ON DELETE SET NULL,
  submitted_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  assigned_reviewer_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  status public.editorial_status_type NOT NULL DEFAULT 'submitted',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  decision_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submissions_profile ON public.submissions(profile_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.correction_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID REFERENCES public.submissions(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  field_key TEXT,
  note TEXT NOT NULL,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_correction_notes_profile ON public.correction_notes(profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.submission_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submission_id UUID REFERENCES public.submissions(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT DEFAULT '',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submission_events_profile ON public.submission_events(profile_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 7. PAYMENTS & SUBSCRIPTIONS (RAZORPAY + INR PAISE)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  plan_code TEXT NOT NULL DEFAULT 'standard_annual',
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
  reconciliation_notes TEXT DEFAULT '',
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_profile ON public.payments(profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  processing_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  plan_name TEXT NOT NULL DEFAULT 'Standard Annual Plan',
  status public.subscription_status_type NOT NULL DEFAULT 'active',
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  last_reminder_sent_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  expired_processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_profile ON public.subscriptions(profile_id, ends_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_expiry ON public.subscriptions(status, ends_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_unique_payment
  ON public.subscriptions(payment_id) WHERE payment_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 8. OPTIONAL INDEPENDENT VERIFICATION SYSTEM
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  status public.verification_status_type NOT NULL DEFAULT 'pending',
  applicant_statement TEXT NOT NULL DEFAULT '',
  official_registration_number TEXT DEFAULT '',
  reviewer_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewer_notes TEXT DEFAULT '',
  more_info_request TEXT DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_requests_profile ON public.verification_requests(profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_request_id UUID NOT NULL REFERENCES public.verification_requests(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  document_type TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'verification-documents',
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_docs_req ON public.verification_documents(verification_request_id);

-- -----------------------------------------------------------------------------
-- 9. ANALYTICS, REVIEWS, NOTIFICATIONS, SETTINGS & AUDIT LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'contact_click')),
  viewer_hash TEXT,
  referrer TEXT DEFAULT '',
  user_agent_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_views_profile_date ON public.profile_views(profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.daily_profile_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stat_date DATE NOT NULL,
  views_count INTEGER NOT NULL DEFAULT 0 CHECK (views_count >= 0),
  contact_clicks_count INTEGER NOT NULL DEFAULT 0 CHECK (contact_clicks_count >= 0),
  UNIQUE (profile_id, stat_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_stats_date ON public.daily_profile_stats(stat_date DESC);

CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_profile_status ON public.reviews(profile_id, status);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  email_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (
    email_status IN ('not_configured', 'queued', 'sent', 'failed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- 10. TRIGGERS (Search Vector, BizNex ID, Updated At, Auth User Sync)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profiles_search_vector_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.search_vector :=
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.display_name, '')), 'A') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.biznex_id, '')), 'A') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.tagline, '')), 'B') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.primary_industry_or_role, '')), 'B') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.city, '') || ' ' || COALESCE(NEW.district, '') || ' ' || COALESCE(NEW.state, '')), 'C') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.overview, '')), 'D');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_search_vector ON public.profiles;
CREATE TRIGGER trg_profiles_search_vector
  BEFORE INSERT OR UPDATE OF display_name, biznex_id, tagline, primary_industry_or_role, city, district, state, overview
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_search_vector_trigger();

REVOKE ALL ON FUNCTION public.profiles_search_vector_trigger() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.generate_biznex_id(p_category_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prefix TEXT;
  v_seq BIGINT;
  v_year TEXT;
BEGIN
  SELECT id_prefix INTO v_prefix FROM public.categories WHERE id = p_category_id;
  IF v_prefix IS NULL THEN
    v_prefix := 'GEN';
  END IF;
  v_seq := pg_catalog.nextval('public.biznex_id_seq');
  v_year := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'BNP-' || v_prefix || '-' || v_year || '-' || pg_catalog.lpad(v_seq::TEXT, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_biznex_id(UUID) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assign_biznex_id_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.biznex_id IS NULL OR pg_catalog.btrim(NEW.biznex_id) = '' THEN
    NEW.biznex_id := public.generate_biznex_id(NEW.category_id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_biznex_id_on_insert() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_profiles_assign_biznex_id ON public.profiles;
CREATE TRIGGER trg_profiles_assign_biznex_id
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_biznex_id_on_insert();

-- Apply updated_at triggers
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_profiles', 'categories', 'category_fields', 'profiles',
    'profile_field_values', 'profile_sections', 'submissions',
    'payments', 'subscriptions', 'verification_requests', 'reviews', 'admin_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Sync auth.users -> user_profiles + default contributor role
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, phone_country_code)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone_country_code', '+91')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'contributor')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated, service_role;
