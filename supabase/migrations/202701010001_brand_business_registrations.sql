-- =============================================================================
-- Migration: 202701010001_brand_business_registrations.sql
-- Purpose: Normalized Brand Profile Section 8 (Business Registrations &
--          Certifications) table, privacy-safe public RPC, per-registration
--          admin verification, privileged column trigger guard, and RLS.
-- Target project: kgqkvetdhtvlkvktdind (PostgreSQL 17)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.brand_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  registration_group TEXT NOT NULL CHECK (registration_group IN ('main', 'additional')),
  registration_type TEXT NOT NULL CHECK (
    registration_type IN (
      'gst',
      'udyam',
      'gomasta',
      'startup_india',
      'trademark',
      'fssai',
      'iso',
      'cin',
      'llpin',
      'iec',
      'bis',
      'nsic',
      'gem',
      'rera',
      'drug_license',
      'pollution_control',
      'other'
    )
  ),
  registration_name TEXT NOT NULL CHECK (char_length(btrim(registration_name)) BETWEEN 2 AND 160),
  registration_number TEXT NOT NULL CHECK (char_length(btrim(registration_number)) BETWEEN 1 AND 120),
  registration_year SMALLINT CHECK (
    registration_year IS NULL OR (registration_year >= 1800 AND registration_year <= 2100)
  ),
  issuing_authority TEXT NOT NULL DEFAULT '' CHECK (char_length(issuing_authority) <= 180),
  valid_from DATE,
  valid_until DATE CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from),
  supporting_document_bucket TEXT NOT NULL DEFAULT 'verification-documents',
  supporting_document_path TEXT NOT NULL DEFAULT '' CHECK (char_length(supporting_document_path) <= 400),
  supporting_document_name TEXT NOT NULL DEFAULT '' CHECK (char_length(supporting_document_name) <= 220),
  supporting_document_mime TEXT NOT NULL DEFAULT '' CHECK (
    supporting_document_mime IN ('', 'application/pdf', 'image/jpeg', 'image/png')
  ),
  supporting_document_size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (
    supporting_document_size_bytes >= 0 AND supporting_document_size_bytes <= 10485760
  ),
  additional_information TEXT NOT NULL DEFAULT '' CHECK (char_length(additional_information) <= 1200),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'verified', 'rejected', 'more_info_required')
  ),
  verification_notes TEXT NOT NULL DEFAULT '' CHECK (char_length(verification_notes) <= 1000),
  verified_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes & duplicate-prevention constraints
CREATE UNIQUE INDEX IF NOT EXISTS uq_brand_registrations_main_slot
  ON public.brand_registrations (brand_profile_id, registration_type)
  WHERE registration_group = 'main';

CREATE UNIQUE INDEX IF NOT EXISTS uq_brand_registrations_additional_dedup
  ON public.brand_registrations (
    brand_profile_id,
    registration_type,
    lower(btrim(registration_name)),
    lower(btrim(registration_number))
  )
  WHERE registration_group = 'additional';

CREATE INDEX IF NOT EXISTS idx_brand_registrations_profile_sort
  ON public.brand_registrations (brand_profile_id, registration_group, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_brand_registrations_owner
  ON public.brand_registrations (owner_user_id);

CREATE INDEX IF NOT EXISTS idx_brand_registrations_verified_by
  ON public.brand_registrations (verified_by)
  WHERE verified_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_brand_registrations_verification_status
  ON public.brand_registrations (verification_status, updated_at DESC);

-- Standard updated_at maintenance trigger
DROP TRIGGER IF EXISTS trg_brand_registrations_updated_at ON public.brand_registrations;
CREATE TRIGGER trg_brand_registrations_updated_at
  BEFORE UPDATE ON public.brand_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent contributors from self-verifying or altering admin verification fields,
-- and reset verified status back to 'pending' whenever an owner modifies registration details.
CREATE OR REPLACE FUNCTION public.guard_brand_registration_privileged_columns()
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

  IF TG_OP = 'INSERT' THEN
    NEW.verification_status := 'pending';
    NEW.verification_notes := '';
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
    RETURN NEW;
  END IF;

  IF NEW.brand_profile_id IS DISTINCT FROM OLD.brand_profile_id THEN
    RAISE EXCEPTION 'Unauthorized modification of brand_profile_id';
  END IF;
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'Unauthorized modification of owner_user_id';
  END IF;
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
     OR NEW.verification_notes IS DISTINCT FROM OLD.verification_notes
     OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
    RAISE EXCEPTION 'Unauthorized modification of verification metadata';
  END IF;

  IF NEW.registration_group IS DISTINCT FROM OLD.registration_group
     OR NEW.registration_type IS DISTINCT FROM OLD.registration_type
     OR NEW.registration_name IS DISTINCT FROM OLD.registration_name
     OR NEW.registration_number IS DISTINCT FROM OLD.registration_number
     OR NEW.registration_year IS DISTINCT FROM OLD.registration_year
     OR NEW.issuing_authority IS DISTINCT FROM OLD.issuing_authority
     OR NEW.valid_from IS DISTINCT FROM OLD.valid_from
     OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
     OR NEW.supporting_document_path IS DISTINCT FROM OLD.supporting_document_path THEN
    NEW.verification_status := 'pending';
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_brand_registration_privileged_columns ON public.brand_registrations;
CREATE TRIGGER trg_guard_brand_registration_privileged_columns
  BEFORE INSERT OR UPDATE ON public.brand_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_brand_registration_privileged_columns();

REVOKE ALL ON FUNCTION public.guard_brand_registration_privileged_columns()
  FROM PUBLIC, anon, authenticated, service_role;

-- Row Level Security: private to owners and editorial/admin staff so
-- supporting_document_path and verification_notes are NEVER exposed via raw table SELECT.
ALTER TABLE public.brand_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners and staff read brand_registrations" ON public.brand_registrations;
CREATE POLICY "Owners and staff read brand_registrations"
  ON public.brand_registrations FOR SELECT
  TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

DROP POLICY IF EXISTS "Owners insert own brand_registrations" ON public.brand_registrations;
CREATE POLICY "Owners insert own brand_registrations"
  ON public.brand_registrations FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.categories c ON c.id = p.category_id
      WHERE p.id = brand_profile_id
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND p.editorial_status IN ('draft', 'changes_requested', 'approved')
        AND c.slug = 'brand'
    )
    AND (
      supporting_document_path = ''
      OR (
        pg_catalog.strpos(supporting_document_path, '..') = 0
        AND supporting_document_path NOT LIKE '/%'
        AND supporting_document_path LIKE ((SELECT auth.uid())::TEXT || '/' || brand_profile_id::TEXT || '/verification/%')
      )
    )
  );

DROP POLICY IF EXISTS "Owners update own brand_registrations" ON public.brand_registrations;
CREATE POLICY "Owners update own brand_registrations"
  ON public.brand_registrations FOR UPDATE
  TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = brand_profile_id
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND p.editorial_status IN ('draft', 'changes_requested', 'approved')
    )
  )
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND (
      supporting_document_path = ''
      OR (
        pg_catalog.strpos(supporting_document_path, '..') = 0
        AND supporting_document_path NOT LIKE '/%'
        AND supporting_document_path LIKE ((SELECT auth.uid())::TEXT || '/' || brand_profile_id::TEXT || '/verification/%')
      )
    )
  );

DROP POLICY IF EXISTS "Owners delete own brand_registrations" ON public.brand_registrations;
CREATE POLICY "Owners delete own brand_registrations"
  ON public.brand_registrations FOR DELETE
  TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = brand_profile_id
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND p.editorial_status IN ('draft', 'changes_requested', 'approved')
    )
  );

DROP POLICY IF EXISTS "Admins manage all brand_registrations" ON public.brand_registrations;
CREATE POLICY "Admins manage all brand_registrations"
  ON public.brand_registrations FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- Public privacy-preserving RPC for published Brand Profiles.
-- Never returns supporting_document_path, supporting_document_name,
-- verification_notes, verified_by, or owner_user_id.
CREATE OR REPLACE FUNCTION public.get_public_brand_registrations(p_profile_id UUID)
RETURNS TABLE (
  id UUID,
  registration_group TEXT,
  registration_type TEXT,
  registration_name TEXT,
  registration_number TEXT,
  registration_year SMALLINT,
  issuing_authority TEXT,
  valid_from DATE,
  valid_until DATE,
  additional_information TEXT,
  verification_status TEXT,
  verified_at TIMESTAMPTZ,
  sort_order INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    br.id,
    br.registration_group,
    br.registration_type,
    br.registration_name,
    br.registration_number,
    br.registration_year,
    br.issuing_authority,
    br.valid_from,
    br.valid_until,
    br.additional_information,
    CASE
      WHEN br.verification_status = 'verified' THEN 'verified'
      ELSE 'pending'
    END AS verification_status,
    CASE
      WHEN br.verification_status = 'verified' THEN br.verified_at
      ELSE NULL
    END AS verified_at,
    br.sort_order
  FROM public.brand_registrations br
  JOIN public.profiles p ON p.id = br.brand_profile_id
  JOIN public.categories c ON c.id = p.category_id
  WHERE br.brand_profile_id = p_profile_id
    AND p.editorial_status = 'approved'
    AND p.publication_status = 'published'
    AND p.deleted_at IS NULL
    AND c.slug = 'brand'
    AND br.verification_status <> 'rejected'
    AND char_length(btrim(br.registration_number)) > 0
  ORDER BY
    CASE WHEN br.registration_group = 'main' THEN 0 ELSE 1 END,
    br.sort_order ASC,
    br.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_brand_registrations(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_brand_registrations(UUID) TO anon, authenticated, service_role;
