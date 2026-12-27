-- =============================================================================
-- BizNexpedia Migration: Brand (BRD) Profile Enhancement
-- File: 202612280001_brand_profile_enhancement.sql
--
-- Safe, forward-only, and idempotent:
--   * Preserves ALL existing IND, BIZ, BRD, ORG, INS, and DOC categories.
--   * Preserves ALL existing Brand category_fields (sort_order 1..5) and
--     existing profile_field_values without overwriting user data.
--   * Adds the missing structured Brand fields under the 'brand' category:
--       - Section 1 (Origin): brand_origin_city, brand_origin_state, brand_origin_country
--       - Section 2 (Ownership & Leadership): legal_company_name, ownership_type, founders_list, leadership_list
--       - Section 3 (Products, Services & Market Presence): products_list, services_list, brand_usp,
--         target_audience, customer_segment, industry_segment, market_presence,
--         distribution_channels_other, operational_locations
--       - Section 4 (Brand Authority & Recognition): awards_recognition, brand_certifications,
--         brand_milestones, strategic_partnerships
--       - Optional Network & CSR: available_for_franchise, available_for_dealership,
--         franchise_inquiry_link, csr_initiatives
--       - Section 7 (Official Sources & SEO): official_references, seo_keywords, canonical_url, og_image_url
--   * Extends get_public_profiles() industry filter cleanly to also match
--     brand_category, industry_segment, and market_presence while preserving its
--     exact signature, security settings, and GRANT EXECUTE permissions.
--
-- NOTE: Do NOT apply to production without explicit authorization.
-- =============================================================================

DO $$
DECLARE
  v_brd UUID;
BEGIN
  SELECT id INTO v_brd FROM public.categories WHERE slug = 'brand';

  IF v_brd IS NULL THEN
    RAISE EXCEPTION 'Brand category (slug = ''brand'') not found';
  END IF;

  INSERT INTO public.category_fields (
    category_id, field_key, label, field_type, placeholder, help_text, options_json,
    is_required, is_searchable, is_public, section_group, sort_order
  )
  VALUES
    -- Section 1: Brand Origin (separate from Headquarters)
    (v_brd, 'brand_origin_city', 'Brand Origin City', 'text', 'e.g., Mumbai / Bengaluru', 'City where the brand originally started.', '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 6),
    (v_brd, 'brand_origin_state', 'Brand Origin State', 'text', 'e.g., Maharashtra', 'State/region of brand origin.', '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 7),
    (v_brd, 'brand_origin_country', 'Brand Origin Country', 'text', 'e.g., India', 'Country of brand origin.', '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 8),

    -- Section 2: Ownership & Leadership
    (v_brd, 'legal_company_name', 'Legal Company Name', 'text', 'e.g., Acme Consumer Brands Pvt. Ltd.', 'Registered entity owning the brand.', '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 9),
    (v_brd, 'ownership_type', 'Ownership Type', 'select', 'Select ownership type', 'Legal ownership classification.', '["Private Limited","Public Limited","Partnership","LLP","Sole Proprietorship","Family Owned","Government Owned","Non-Profit","Other"]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 10),
    (v_brd, 'founders_list', 'Founder / Co-Founder(s)', 'tags', NULL, 'Repeatable founders and co-founders with name and role.', '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 11),
    (v_brd, 'leadership_list', 'Current Leadership (CEO / MD / Brand Head)', 'tags', NULL, 'Repeatable current leadership entries with name and designation.', '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 12),

    -- Section 3: Products, Services & Market Presence
    (v_brd, 'products_list', 'Products', 'tags', NULL, 'Repeatable products with name, short description, and category.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 13),
    (v_brd, 'services_list', 'Services', 'tags', NULL, 'Repeatable brand services with name and short description.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 14),
    (v_brd, 'brand_usp', 'Brand USP (Unique Selling Proposition)', 'textarea', 'What sets this brand apart in quality, innovation, or trust...', 'Distinctive value proposition.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 15),
    (v_brd, 'target_audience', 'Target Audience', 'text', 'e.g., Urban millennials, MSME founders, parents', 'Primary customer demographic or buyer group.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 16),
    (v_brd, 'customer_segment', 'Customer Segment', 'text', 'e.g., D2C, B2B, B2C, Enterprise', 'Customer classification.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 17),
    (v_brd, 'industry_segment', 'Industry Segment', 'text', 'e.g., Specialty Coffee, SaaS, Clean Beauty', 'Sub-industry or market vertical.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 18),
    (v_brd, 'market_presence', 'Market Presence', 'select', 'Select reach', 'Geographic scale of brand availability.', '["Local","Regional","National","International","Global"]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 19),
    (v_brd, 'distribution_channels_other', 'Other Distribution Channel', 'text', 'Specify custom availability or distribution channel...', 'Custom channel details when Other is selected.', '[]'::jsonb, FALSE, FALSE, TRUE, 'products_market', 20),
    (v_brd, 'operational_locations', 'Operational Locations', 'tags', NULL, 'Repeatable operating cities, states, and countries.', '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 21),

    -- Section 4: Brand Authority & Recognition
    (v_brd, 'awards_recognition', 'Awards & Recognition', 'tags', NULL, 'Submitted awards with name, awarding body, and year.', '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 22),
    (v_brd, 'brand_certifications', 'Certifications', 'tags', NULL, 'Submitted brand certifications (e.g., ISO, FSSAI, BIS) with authority and optional year.', '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 23),
    (v_brd, 'brand_milestones', 'Brand Milestones', 'tags', NULL, 'Key growth milestones with title, description, and year.', '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 24),
    (v_brd, 'strategic_partnerships', 'Strategic Partnerships', 'tags', NULL, 'Notable brand partnerships with description and optional website.', '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 25),

    -- Optional Brand Network & CSR
    (v_brd, 'available_for_franchise', 'Available for Franchise', 'boolean', NULL, 'Whether franchise enquiries are accepted.', '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 26),
    (v_brd, 'available_for_dealership', 'Available for Dealership', 'boolean', NULL, 'Whether dealership enquiries are accepted.', '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 27),
    (v_brd, 'franchise_inquiry_link', 'Franchise / Dealership Enquiry Link or Email', 'text', 'e.g., partners@brand.com or https://brand.com/franchise', 'Official link or email for partnership enquiries.', '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 28),
    (v_brd, 'csr_initiatives', 'CSR / Social Initiatives', 'tags', NULL, 'Official social or sustainability initiatives.', '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 29),

    -- Section 7: Official Sources & SEO Metadata
    (v_brd, 'official_references', 'Official Brand References', 'tags', NULL, 'Official press kits, registry listings, or verification source URLs.', '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 30),
    (v_brd, 'seo_keywords', 'SEO Keywords', 'tags', 'e.g., organic tea, Indian D2C brand', 'Search keywords for encyclopedia metadata.', '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 31),
    (v_brd, 'canonical_url', 'Canonical URL Override', 'text', 'https://biznexpedia.com/profiles/...', 'Optional canonical metadata override.', '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 32),
    (v_brd, 'og_image_url', 'Open Graph Image URL Override', 'text', 'https://...', 'Optional social sharing preview image URL.', '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 33)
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

-- Extend get_public_profiles() city & industry filters cleanly to include Brand
-- operational_locations, brand_category, industry_segment, and market_presence.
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
            AND cf.field_key IN ('practice_city', 'brand_origin_city', 'operational_locations')
            AND cf.is_public = TRUE
            AND (
              fv.value_text ILIKE '%' || pg_catalog.btrim(p_city) || '%'
              OR fv.value_json::TEXT ILIKE '%' || pg_catalog.btrim(p_city) || '%'
            )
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
            AND cf.field_key IN (
              'specialization',
              'hospital_clinic_name',
              'professional_category',
              'brand_category',
              'industry_segment',
              'market_presence'
            )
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
