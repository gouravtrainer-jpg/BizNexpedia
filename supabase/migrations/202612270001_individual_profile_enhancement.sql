-- =============================================================================
-- BizNexpedia Migration: Individual (IND) Profile Enhancement
-- File: 202612270001_individual_profile_enhancement.sql
--
-- Safe, forward-only, and idempotent:
--   * Preserves ALL existing IND, BIZ, BRD, ORG, INS, and DOC categories.
--   * Preserves ALL existing Individual category_fields (sort_order 1..6) and
--     existing profile_field_values without overwriting user data.
--   * Adds the new structured Individual fields under the 'individual' category:
--       - Section 1: professional_category, total_experience_years, employment_type, working_mode
--       - Section 2: specialization, core_skills, subjects_topics, qualifications_list, certifications_list
--       - Section 3: experience_entries, total_workshops_conducted, total_participants_trained, total_organizations_served
--       - Section 4: speaking_engagements, books_authored
--       - Section 5: services_offered, services_offered_other
--       - Section 7: available_for_collaboration, collaboration_types
--       - Section 8: career_highlights, projects_list
--   * Updates get_public_profiles() so public searchable array fields (value_json)
--     like core_skills, subjects_topics, specialization & services_offered match keyword searches.
--
-- NOTE: Do NOT apply directly to production without explicit authorization.
-- =============================================================================

DO $$
DECLARE
  v_ind UUID;
BEGIN
  SELECT id INTO v_ind FROM public.categories WHERE slug = 'individual';

  IF v_ind IS NULL THEN
    RAISE EXCEPTION 'Individual category (slug = ''individual'') not found';
  END IF;

  INSERT INTO public.category_fields (
    category_id, field_key, label, field_type, placeholder, help_text, options_json,
    is_required, is_searchable, is_public, section_group, sort_order
  )
  VALUES
    -- Section 1: Profile Category & Basic Details
    (v_ind, 'professional_category', 'Professional Category', 'select', 'Select professional category', 'Primary role classification (preserves Trainer / Teacher workflows separately from DOC).', '["Trainer","Teacher","Educator","Coach","Speaker","Consultant","Other"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 7),
    (v_ind, 'total_experience_years', 'Total Years of Experience', 'number', 'e.g., 10', 'Total years of professional experience.', '[]'::jsonb, FALSE, FALSE, TRUE, 'basic_personal', 8),
    (v_ind, 'employment_type', 'Employment Type', 'select', 'Select employment type', 'Current primary engagement model.', '["Full-time","Part-time","Freelance","Self-employed","Contract","Other"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 9),
    (v_ind, 'working_mode', 'Working Mode', 'select', 'Select working mode', 'Availability for online, offline, or hybrid sessions.', '["Online","Offline","Both"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 10),

    -- Section 2: Professional Details & Specialization
    (v_ind, 'specialization', 'Specialization', 'tags', 'e.g., Corporate Training & L&D, AI Engineering', 'Main professional specialization(s).', '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 11),
    (v_ind, 'core_skills', 'Core Skills', 'tags', 'e.g., Leadership, Public Speaking, Python', 'Professional skills displayed as tags.', '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 12),
    (v_ind, 'subjects_topics', 'Subjects / Topics', 'tags', 'e.g., Data Structures, Constitutional Law, Communication', 'Teaching, training, or speaking subjects/topics.', '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 13),
    (v_ind, 'qualifications_list', 'Qualifications', 'tags', NULL, 'Structured academic degrees and qualifications.', '[]'::jsonb, FALSE, FALSE, TRUE, 'professional_details', 14),
    (v_ind, 'certifications_list', 'Certifications', 'tags', 'e.g., PMP, AWS Solutions Architect', 'Professional certifications earned.', '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 15),

    -- Section 3: Professional Experience & Statistics
    (v_ind, 'experience_entries', 'Professional Experience', 'tags', NULL, 'Employment and professional role history.', '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 16),
    (v_ind, 'total_workshops_conducted', 'Total Workshops Conducted', 'number', 'e.g., 120', 'Optional cumulative count of workshops conducted.', '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 17),
    (v_ind, 'total_participants_trained', 'Total Participants Trained', 'number', 'e.g., 5000', 'Optional cumulative count of participants trained.', '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 18),
    (v_ind, 'total_organizations_served', 'Total Organizations Served', 'number', 'e.g., 45', 'Optional cumulative count of organizations served.', '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 19),

    -- Section 4: Achievements, Recognition & Books
    (v_ind, 'speaking_engagements', 'Speaking Engagements', 'tags', 'e.g., TEDx Talk 2024, IIT Bombay Summit', 'Notable conferences, seminars, or speaking events.', '[]'::jsonb, FALSE, TRUE, TRUE, 'achievements_books', 20),
    (v_ind, 'books_authored', 'Books Authored', 'tags', NULL, 'Published books with Book Name and Amazon / Website Link.', '[]'::jsonb, FALSE, FALSE, TRUE, 'achievements_books', 21),

    -- Section 5: Services Offered
    (v_ind, 'services_offered', 'Services Offered', 'tags', NULL, 'Multi-select professional services offered.', '["Corporate Training","Academic Teaching","Workshop Facilitation","Keynote Speaking","1-on-1 Coaching & Mentoring","Curriculum Design","Leadership Advisory","Domain & Technical Consulting","Career Guidance","Other"]'::jsonb, FALSE, TRUE, TRUE, 'services', 22),
    (v_ind, 'services_offered_other', 'Other Service Details', 'text', 'Describe custom service...', 'Custom description when Other is selected under Services Offered.', '[]'::jsonb, FALSE, FALSE, TRUE, 'services', 23),

    -- Section 7: Available for Collaboration
    (v_ind, 'available_for_collaboration', 'Available for Collaboration', 'boolean', NULL, 'Whether available for talks, workshops, or collaborations.', '[]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 24),
    (v_ind, 'collaboration_types', 'Collaboration Options', 'tags', NULL, 'Selected collaboration formats when available.', '["Guest Lecture","Podcast","Webinar","Workshop","Corporate Training","Panel Discussion","Conference","Mentorship","Other"]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 25),

    -- Section 8: Additional Encyclopedia Sections
    (v_ind, 'career_highlights', 'Career Highlights', 'textarea', 'Summarize key career milestones and inflection points...', 'Optional career milestone summary.', '[]'::jsonb, FALSE, TRUE, TRUE, 'encyclopedia_extra', 26),
    (v_ind, 'projects_list', 'Projects', 'tags', NULL, 'Notable independent or collaborative projects.', '[]'::jsonb, FALSE, FALSE, TRUE, 'encyclopedia_extra', 27)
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

-- Extend get_public_profiles() keyword search so public searchable JSON tag arrays
-- (e.g., core_skills, subjects_topics, specialization, services_offered) also match searches.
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
            AND cf.field_key IN ('specialization', 'hospital_clinic_name', 'professional_category')
            AND cf.is_public = TRUE
            AND (
              fv.value_text ILIKE '%' || pg_catalog.btrim(p_industry) || '%'
              OR fv.value_json::TEXT ILIKE '%' || pg_catalog.btrim(p_industry) || '%'
            )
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
                  AND (
                    fv.value_text ILIKE '%' || pg_catalog.btrim(p_query) || '%'
                    OR fv.value_json::TEXT ILIKE '%' || pg_catalog.btrim(p_query) || '%'
                  )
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
