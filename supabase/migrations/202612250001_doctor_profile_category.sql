-- =============================================================================
-- BizNexpedia Migration: Doctor / Medical Professional Profile Category
-- File: 202612250001_doctor_profile_category.sql
-- Safe & forward-only:
--   * Adds the 'doctor' category (DOC prefix, Exempt / Free base listing)
--   * Seeds Doctor category_fields without affecting IND/BIZ/BRD/ORG/INS
--   * Extends get_public_profiles() search & city filters to match Doctor
--     specialization, medical_qualification, hospital_clinic_name & practice_city
-- =============================================================================

-- 1. Add Canonical Doctor / Medical Professional Category (separate from IND/Educators)
INSERT INTO public.categories (
  slug, name, singular_name, description, icon, id_prefix,
  is_paid_required, default_plan_amount_paise, validity_days, sort_order, is_active
)
VALUES (
  'doctor',
  'Doctors & Medical Professionals',
  'Doctor / Medical Professional',
  'Licensed physicians, surgeons, dentists, AYUSH practitioners, and medical specialists across India.',
  'Stethoscope',
  'DOC',
  FALSE,
  0,
  365,
  6,
  TRUE
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  singular_name = EXCLUDED.singular_name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE;

-- 2. Seed Doctor Category Fields across the 8 structured sections
DO $$
DECLARE
  v_doc UUID;
BEGIN
  SELECT id INTO v_doc FROM public.categories WHERE slug = 'doctor';

  IF v_doc IS NULL THEN
    RAISE EXCEPTION 'Doctor category missing after upsert';
  END IF;

  INSERT INTO public.category_fields (
    category_id, field_key, label, field_type, placeholder, help_text, options_json,
    is_required, is_searchable, is_public, section_group, sort_order
  )
  VALUES
    -- Section 1: Basic & Personal Details (languages alongside core display_name, tagline, logo_url, city, state, country)
    (v_doc, 'languages_known', 'Languages', 'tags', 'e.g., English, Hindi, Marathi', 'Languages spoken with patients.', '[]'::jsonb, FALSE, FALSE, TRUE, 'basic_personal', 1),

    -- Section 2: Professional Details
    (v_doc, 'medical_qualification', 'Medical Qualification', 'text', 'e.g., MBBS, MD (General Medicine)', 'Primary medical degree(s) and fellowships.', '["MBBS","MD","MS","BDS","MDS","DM","MCh","DNB","BAMS","BHMS","BUMS","Fellowship"]'::jsonb, TRUE, TRUE, TRUE, 'professional', 2),
    (v_doc, 'specialization', 'Specialization', 'text', 'e.g., Cardiology, Pediatrics, Orthopedics', 'Primary clinical or surgical specialty.', '["General Medicine","Cardiology","Dermatology","Pediatrics","Orthopedics","Gynecology & Obstetrics","Neurology","Ophthalmology","ENT","Psychiatry","Dentistry","General Surgery","Oncology","Gastroenterology","Pulmonology","Urology","Endocrinology","Radiology","Ayurveda","Homeopathy","Other"]'::jsonb, TRUE, TRUE, TRUE, 'professional', 3),
    (v_doc, 'total_experience_years', 'Total Experience (years)', 'number', 'e.g., 12', 'Total years of clinical practice.', '[]'::jsonb, FALSE, FALSE, TRUE, 'professional', 4),
    (v_doc, 'medical_registration_number', 'Medical Registration Number', 'text', 'e.g., MMC-2016/04/1234', 'Reviewed by administrators; does not automatically grant a Verified badge.', '[]'::jsonb, TRUE, FALSE, FALSE, 'professional_private', 5),
    (v_doc, 'medical_registration_council', 'Medical Registration Council', 'text', 'e.g., National Medical Commission (NMC) / Maharashtra Medical Council', 'Issuing state or national medical council reviewed by administrators.', '[]'::jsonb, TRUE, FALSE, FALSE, 'professional_private', 6),

    -- Section 3: Hospital / Clinic Details
    (v_doc, 'hospital_clinic_name', 'Hospital or Clinic Name', 'text', 'e.g., Apollo Hospitals / Care Clinic', 'Primary hospital, nursing home, or clinic name.', '[]'::jsonb, TRUE, TRUE, TRUE, 'practice', 7),
    (v_doc, 'current_designation', 'Current Designation', 'text', 'e.g., Senior Consultant Cardiologist', 'Clinical position at the hospital or clinic.', '[]'::jsonb, FALSE, TRUE, TRUE, 'practice', 8),
    (v_doc, 'practice_city', 'Practice City', 'text', 'e.g., Nagpur', 'City where the hospital or clinic is located.', '[]'::jsonb, FALSE, TRUE, TRUE, 'practice', 9),
    (v_doc, 'consultation_mode', 'Consultation Mode', 'select', 'Select consultation mode', 'Available patient consultation format.', '["Online","Offline","Both"]'::jsonb, TRUE, TRUE, TRUE, 'practice', 10),

    -- Section 4: Achievements (Single combined optional text field)
    (v_doc, 'achievements_summary', 'Achievements', 'textarea', 'Awards, Recognitions, Research, Notable Contributions', 'Single summary of honors, research papers, or notable clinical contributions.', '[]'::jsonb, FALSE, TRUE, TRUE, 'achievements', 11),

    -- Section 5: Books / Publications (Repeatable JSON array of { name, link })
    (v_doc, 'books_publications', 'Books / Publications', 'tags', NULL, 'Published medical books, monographs, or clinical guides.', '[]'::jsonb, FALSE, FALSE, TRUE, 'publications', 12),

    -- Section 6: Available for Collaboration
    (v_doc, 'available_for_collaboration', 'Available for Collaboration', 'boolean', NULL, 'Whether available for medical talks, camps, or media collaborations.', '[]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 13),
    (v_doc, 'collaboration_types', 'Collaboration Types', 'tags', NULL, 'Selected collaboration formats when available.', '["Guest Lecture","Podcast","Webinar","Health Camp","Conference","Other"]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 14),

    -- Section 8: Declaration & Submission (internal attestation flag)
    (v_doc, 'declaration_accepted', 'Declaration Accepted', 'boolean', NULL, 'Author confirmation prior to editorial submission.', '[]'::jsonb, TRUE, FALSE, FALSE, 'declaration', 15)
  ON CONFLICT (category_id, field_key) DO UPDATE SET
    label = EXCLUDED.label,
    field_type = EXCLUDED.field_type,
    placeholder = EXCLUDED.placeholder,
    help_text = EXCLUDED.help_text,
    options_json = EXCLUDED.options_json,
    is_required = EXCLUDED.is_required,
    is_searchable = EXCLUDED.is_searchable,
    is_public = EXCLUDED.is_public,
    section_group = EXCLUDED.section_group,
    sort_order = EXCLUDED.sort_order;
END $$;

-- 3. Extend get_public_profiles() to also search public searchable category fields
-- (e.g., Doctor specialization, hospital/clinic name, medical qualification, practice_city)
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
        OR EXISTS (
          SELECT 1
          FROM public.profile_field_values fv
          INNER JOIN public.category_fields cf ON cf.id = fv.field_id
          WHERE fv.profile_id = p.id
            AND cf.field_key = 'practice_city'
            AND cf.is_public = TRUE
            AND fv.value_text ILIKE '%' || pg_catalog.btrim(p_city) || '%'
        )
      )
      AND (
        p_industry IS NULL
        OR pg_catalog.btrim(p_industry) = ''
        OR p.primary_industry_or_role ILIKE '%' || pg_catalog.btrim(p_industry) || '%'
        OR EXISTS (
          SELECT 1
          FROM public.profile_field_values fv
          INNER JOIN public.category_fields cf ON cf.id = fv.field_id
          WHERE fv.profile_id = p.id
            AND cf.field_key IN ('specialization', 'hospital_clinic_name')
            AND cf.is_public = TRUE
            AND fv.value_text ILIKE '%' || pg_catalog.btrim(p_industry) || '%'
        )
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
              OR EXISTS (
                SELECT 1
                FROM public.profile_field_values fv
                INNER JOIN public.category_fields cf ON cf.id = fv.field_id
                WHERE fv.profile_id = p.id
                  AND cf.is_searchable = TRUE
                  AND cf.is_public = TRUE
                  AND fv.value_text ILIKE '%' || pg_catalog.btrim(p_query) || '%'
              )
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
