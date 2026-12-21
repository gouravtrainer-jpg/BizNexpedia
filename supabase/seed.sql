-- =============================================================================
-- BizNexpedia Seed Data (Categories, Dynamic Category Fields, Platform Settings)
-- File: supabase/seed.sql
-- =============================================================================

-- 1. Seed the 5 Canonical Categories
INSERT INTO public.categories (
  slug, name, singular_name, description, icon, id_prefix,
  is_paid_required, default_plan_amount_paise, validity_days, sort_order, is_active
)
VALUES
  (
    'individual',
    'Individuals',
    'Individual',
    'Founders, executives, researchers, educators, artists, public figures, and domain specialists across India.',
    'UserCheck',
    'IND',
    FALSE,
    0,
    365,
    1,
    TRUE
  ),
  (
    'business',
    'Businesses',
    'Business',
    'Startups, MSMEs, enterprises, consultancies, manufacturers, and service providers shaping India''s economy.',
    'Building2',
    'BIZ',
    TRUE,
    199900, -- INR 1,999.00
    365,
    2,
    TRUE
  ),
  (
    'brand',
    'Brands',
    'Brand',
    'Consumer labels, D2C products, heritage houses, and digital-first brands trusted across markets.',
    'Award',
    'BRD',
    TRUE,
    299900, -- INR 2,999.00
    365,
    3,
    TRUE
  ),
  (
    'organisation',
    'Organisations',
    'Organisation',
    'NGOs, industry associations, chambers of commerce, foundations, trusts, and civic bodies.',
    'Landmark',
    'ORG',
    FALSE,
    0,
    365,
    4,
    TRUE
  ),
  (
    'institution',
    'Institutions',
    'Institution',
    'Universities, colleges, research institutes, hospitals, think tanks, and centres of excellence.',
    'GraduationCap',
    'INS',
    FALSE,
    0,
    365,
    5,
    TRUE
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  singular_name = EXCLUDED.singular_name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order;

-- 2. Seed Dynamic Category Fields per Category
DO $$
DECLARE
  v_ind UUID;
  v_biz UUID;
  v_brd UUID;
  v_org UUID;
  v_ins UUID;
BEGIN
  SELECT id INTO v_ind FROM public.categories WHERE slug = 'individual';
  SELECT id INTO v_biz FROM public.categories WHERE slug = 'business';
  SELECT id INTO v_brd FROM public.categories WHERE slug = 'brand';
  SELECT id INTO v_org FROM public.categories WHERE slug = 'organisation';
  SELECT id INTO v_ins FROM public.categories WHERE slug = 'institution';

  -- INDIVIDUAL FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_ind, 'current_role_title', 'Current Role / Designation', 'text', 'e.g., Chief Scientist / Managing Partner', 'Primary professional title or public designation.', '[]'::jsonb, TRUE, TRUE, TRUE, 'identity', 1),
    (v_ind, 'affiliated_organisation', 'Affiliated Organisation / Company', 'text', 'e.g., Indian Institute of Science', 'Primary institution or company affiliation.', '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 2),
    (v_ind, 'expertise_areas', 'Areas of Expertise', 'tags', 'e.g., FinTech, Renewable Energy, Constitutional Law', 'Comma-separated key domains or specializations.', '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 3),
    (v_ind, 'education_summary', 'Education & Credentials', 'textarea', 'Degrees, alma maters, fellowships, or board certifications', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 4),
    (v_ind, 'notable_achievements', 'Notable Achievements & Awards', 'textarea', 'Major awards, patents, publications, or public milestones', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 5),
    (v_ind, 'languages_known', 'Languages', 'tags', 'e.g., English, Hindi, Marathi', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 6)
  ON CONFLICT (category_id, field_key) DO NOTHING;

  -- BUSINESS FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_biz, 'legal_entity_type', 'Legal Structure', 'select', 'Select legal structure', NULL, '["Private Limited Company","Public Limited Company","LLP","Partnership","Sole Proprietorship","One Person Company (OPC)","MSME / Udyam Registered"]'::jsonb, TRUE, TRUE, TRUE, 'identity', 1),
    (v_biz, 'cin_or_udyam', 'CIN / LLPIN / Udyam Number', 'text', 'Optional public registration identifier', 'Displayed only if provided for public transparency.', '[]'::jsonb, FALSE, TRUE, TRUE, 'compliance', 2),
    (v_biz, 'founders', 'Founder(s) & Key Leadership', 'tags', 'e.g., Aarav Sharma, Meera Iyer', 'Key founders, directors, or managing partners.', '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 3),
    (v_biz, 'core_services_products', 'Core Products & Services', 'textarea', 'Describe primary offerings, B2B/B2C solutions, or capabilities', NULL, '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 4),
    (v_biz, 'employee_range', 'Team Size', 'select', 'Select team size', NULL, '["1-10","11-50","51-200","201-500","501-1000","1000+"]'::jsonb, FALSE, TRUE, TRUE, 'details', 5),
    (v_biz, 'operating_regions', 'Operating Regions', 'tags', 'e.g., Pan-India, Maharashtra, South India, Global', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 6)
  ON CONFLICT (category_id, field_key) DO NOTHING;

  -- BRAND FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_brd, 'parent_company', 'Parent Company / House', 'text', 'e.g., Tata Consumer Products Ltd.', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 1),
    (v_brd, 'brand_category', 'Consumer Segment', 'select', 'Select segment', NULL, '["Food & Beverage","Fashion & Apparel","Personal Care & Wellness","Consumer Electronics","Home & Lifestyle","D2C & Retail","Media & Publishing","Mobility & Automotive","B2B SaaS Brand"]'::jsonb, TRUE, TRUE, TRUE, 'identity', 2),
    (v_brd, 'flagship_offerings', 'Flagship Products / Collections', 'textarea', 'Key product lines or signature offerings', NULL, '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 3),
    (v_brd, 'origin_story', 'Brand Story & Heritage', 'textarea', 'Origin, craft philosophy, and brand mission', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 4),
    (v_brd, 'distribution_channels', 'Availability & Channels', 'tags', 'e.g., Exclusive Stores, Retail Chains, Online D2C', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 5)
  ON CONFLICT (category_id, field_key) DO NOTHING;

  -- ORGANISATION FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_org, 'organisation_type', 'Organisation Type', 'select', 'Select organisation type', NULL, '["Non-Profit / NGO","Section 8 Company","Public Charitable Trust","Registered Society","Industry Association","Chamber of Commerce","Think Tank / Policy Body","Cooperative"]'::jsonb, TRUE, TRUE, TRUE, 'identity', 1),
    (v_org, 'focus_sectors', 'Focus Sectors & Causes', 'tags', 'e.g., Education, Healthcare, Skill Development, Trade', NULL, '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 2),
    (v_org, 'governing_leadership', 'Office Bearers / Trustees', 'textarea', 'Chairperson, Secretary, Board members, or Executive Director', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 3),
    (v_org, 'key_initiatives', 'Key Initiatives & Programs', 'textarea', 'Flagship programs, public reports, or community impact', NULL, '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 4),
    (v_org, 'geographic_reach', 'Geographic Reach', 'select', 'Select reach', NULL, '["Local / City","District / Regional","State-wide","National (India)","International"]'::jsonb, FALSE, TRUE, TRUE, 'details', 5)
  ON CONFLICT (category_id, field_key) DO NOTHING;

  -- INSTITUTION FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_ins, 'institution_type', 'Institution Classification', 'select', 'Select classification', NULL, '["University","Autonomous College","Research Institute","Medical & Hospital Institution","School / Academy","Vocational & Skill Institute","Cultural / Heritage Institution"]'::jsonb, TRUE, TRUE, TRUE, 'identity', 1),
    (v_ins, 'affiliation_accreditation', 'Affiliations & Accreditations', 'tags', 'e.g., UGC, AICTE, NAAC A+, NABH, NIRF', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'compliance', 2),
    (v_ins, 'leadership_head', 'Vice-Chancellor / Director / Principal', 'text', 'Current institutional head', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 3),
    (v_ins, 'faculties_departments', 'Faculties, Departments & Centres', 'textarea', 'Major academic or research divisions', NULL, '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 4),
    (v_ins, 'campus_details', 'Campus & Facilities', 'textarea', 'Campus size, libraries, labs, hospitals, or innovation centres', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 5)
  ON CONFLICT (category_id, field_key) DO NOTHING;
END $$;

-- 3. Seed Default Platform Settings
INSERT INTO public.admin_settings (setting_key, setting_value, description, is_public)
VALUES
  (
    'pricing_config',
    '{
      "currency": "INR",
      "gst_inclusive": true,
      "plans": {
        "individual": { "paid_required": false, "amount_paise": 0, "validity_days": 365, "label": "Free Knowledge Listing" },
        "business": { "paid_required": true, "amount_paise": 199900, "validity_days": 365, "label": "Business Annual Listing" },
        "brand": { "paid_required": true, "amount_paise": 299900, "validity_days": 365, "label": "Brand Annual Listing" },
        "organisation": { "paid_required": false, "amount_paise": 0, "validity_days": 365, "label": "Civic & Non-Profit Exempt" },
        "institution": { "paid_required": false, "amount_paise": 0, "validity_days": 365, "label": "Academic & Institution Exempt" }
      }
    }'::jsonb,
    'Configurable INR pricing and exemptions per profile category',
    TRUE
  ),
  (
    'subscription_rules',
    '{
      "reminder_days_before_expiry": [30, 7, 1],
      "grace_period_days": 7,
      "auto_unpublish_on_expiry": true
    }'::jsonb,
    'Automated subscription expiry and unpublishing rules',
    FALSE
  ),
  (
    'platform_defaults',
    '{
      "default_country": "India",
      "default_phone_code": "+91",
      "display_timezone": "Asia/Kolkata",
      "verification_fee_paise": 0,
      "require_email_verification": true
    }'::jsonb,
    'Regional and operational platform defaults',
    TRUE
  )
ON CONFLICT (setting_key) DO NOTHING;
