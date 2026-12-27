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
  ),
  (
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
  sort_order = EXCLUDED.sort_order;

-- 2. Seed Dynamic Category Fields per Category
DO $$
DECLARE
  v_ind UUID;
  v_biz UUID;
  v_brd UUID;
  v_org UUID;
  v_ins UUID;
  v_doc UUID;
BEGIN
  SELECT id INTO v_ind FROM public.categories WHERE slug = 'individual';
  SELECT id INTO v_biz FROM public.categories WHERE slug = 'business';
  SELECT id INTO v_brd FROM public.categories WHERE slug = 'brand';
  SELECT id INTO v_org FROM public.categories WHERE slug = 'organisation';
  SELECT id INTO v_ins FROM public.categories WHERE slug = 'institution';
  SELECT id INTO v_doc FROM public.categories WHERE slug = 'doctor';

  -- INDIVIDUAL FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_ind, 'current_role_title', 'Current Role / Designation', 'text', 'e.g., Chief Scientist / Managing Partner', 'Primary professional title or public designation.', '[]'::jsonb, TRUE, TRUE, TRUE, 'identity', 1),
    (v_ind, 'affiliated_organisation', 'Affiliated Organisation / Company', 'text', 'e.g., Indian Institute of Science', 'Primary institution or company affiliation.', '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 2),
    (v_ind, 'expertise_areas', 'Areas of Expertise', 'tags', 'e.g., FinTech, Renewable Energy, Constitutional Law', 'Comma-separated key domains or specializations.', '[]'::jsonb, TRUE, TRUE, TRUE, 'details', 3),
    (v_ind, 'education_summary', 'Education & Credentials', 'textarea', 'Degrees, alma maters, fellowships, or board certifications', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 4),
    (v_ind, 'notable_achievements', 'Notable Achievements & Awards', 'textarea', 'Major awards, patents, publications, or public milestones', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 5),
    (v_ind, 'languages_known', 'Languages', 'tags', 'e.g., English, Hindi, Marathi', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'details', 6),
    (v_ind, 'professional_category', 'Professional Category', 'select', 'Select professional category', 'Primary role classification.', '["Trainer","Teacher","Educator","Coach","Speaker","Consultant","Other"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 7),
    (v_ind, 'total_experience_years', 'Total Years of Experience', 'number', 'e.g., 10', 'Total years of professional experience.', '[]'::jsonb, FALSE, FALSE, TRUE, 'basic_personal', 8),
    (v_ind, 'employment_type', 'Employment Type', 'select', 'Select employment type', NULL, '["Full-time","Part-time","Freelance","Self-employed","Contract","Other"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 9),
    (v_ind, 'working_mode', 'Working Mode', 'select', 'Select working mode', NULL, '["Online","Offline","Both"]'::jsonb, FALSE, TRUE, TRUE, 'basic_personal', 10),
    (v_ind, 'specialization', 'Specialization', 'tags', 'e.g., Corporate Training & L&D', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 11),
    (v_ind, 'core_skills', 'Core Skills', 'tags', 'e.g., Leadership, Python', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 12),
    (v_ind, 'subjects_topics', 'Subjects / Topics', 'tags', 'e.g., Data Structures, Public Speaking', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 13),
    (v_ind, 'qualifications_list', 'Qualifications', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'professional_details', 14),
    (v_ind, 'certifications_list', 'Certifications', 'tags', 'e.g., PMP, AWS Solutions Architect', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'professional_details', 15),
    (v_ind, 'experience_entries', 'Professional Experience', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 16),
    (v_ind, 'total_workshops_conducted', 'Total Workshops Conducted', 'number', 'e.g., 120', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 17),
    (v_ind, 'total_participants_trained', 'Total Participants Trained', 'number', 'e.g., 5000', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 18),
    (v_ind, 'total_organizations_served', 'Total Organizations Served', 'number', 'e.g., 45', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'experience', 19),
    (v_ind, 'speaking_engagements', 'Speaking Engagements', 'tags', 'e.g., TEDx Talk 2024', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'achievements_books', 20),
    (v_ind, 'books_authored', 'Books Authored', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'achievements_books', 21),
    (v_ind, 'services_offered', 'Services Offered', 'tags', NULL, NULL, '["Corporate Training","Academic Teaching","Workshop Facilitation","Keynote Speaking","1-on-1 Coaching & Mentoring","Curriculum Design","Leadership Advisory","Domain & Technical Consulting","Career Guidance","Other"]'::jsonb, FALSE, TRUE, TRUE, 'services', 22),
    (v_ind, 'services_offered_other', 'Other Service Details', 'text', 'Describe custom service...', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'services', 23),
    (v_ind, 'available_for_collaboration', 'Available for Collaboration', 'boolean', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 24),
    (v_ind, 'collaboration_types', 'Collaboration Options', 'tags', NULL, NULL, '["Guest Lecture","Podcast","Webinar","Workshop","Corporate Training","Panel Discussion","Conference","Mentorship","Other"]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 25),
    (v_ind, 'career_highlights', 'Career Highlights', 'textarea', 'Summarize key career milestones...', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'encyclopedia_extra', 26),
    (v_ind, 'projects_list', 'Projects', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'encyclopedia_extra', 27)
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
    (v_brd, 'distribution_channels', 'Availability & Channels', 'tags', 'e.g., Exclusive Stores, Retail Chains, Online D2C', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'details', 5),
    (v_brd, 'brand_origin_city', 'Brand Origin City', 'text', 'e.g., Mumbai / Bengaluru', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 6),
    (v_brd, 'brand_origin_state', 'Brand Origin State', 'text', 'e.g., Maharashtra', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 7),
    (v_brd, 'brand_origin_country', 'Brand Origin Country', 'text', 'e.g., India', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'identity', 8),
    (v_brd, 'legal_company_name', 'Legal Company Name', 'text', 'e.g., Acme Consumer Brands Pvt. Ltd.', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 9),
    (v_brd, 'ownership_type', 'Ownership Type', 'select', 'Select ownership type', NULL, '["Private Limited","Public Limited","Partnership","LLP","Sole Proprietorship","Family Owned","Government Owned","Non-Profit","Other"]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 10),
    (v_brd, 'founders_list', 'Founder / Co-Founder(s)', 'tags', NULL, NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 11),
    (v_brd, 'leadership_list', 'Current Leadership (CEO / MD / Brand Head)', 'tags', NULL, NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'ownership_leadership', 12),
    (v_brd, 'products_list', 'Products', 'tags', NULL, NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 13),
    (v_brd, 'services_list', 'Services', 'tags', NULL, NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 14),
    (v_brd, 'brand_usp', 'Brand USP (Unique Selling Proposition)', 'textarea', 'Distinctive positioning...', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 15),
    (v_brd, 'target_audience', 'Target Audience', 'text', 'Primary buyer group', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 16),
    (v_brd, 'customer_segment', 'Customer Segment', 'text', 'e.g., D2C, B2B, B2C', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 17),
    (v_brd, 'industry_segment', 'Industry Segment', 'text', 'e.g., Specialty Coffee, SaaS', NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 18),
    (v_brd, 'market_presence', 'Market Presence', 'select', 'Select reach', NULL, '["Local","Regional","National","International","Global"]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 19),
    (v_brd, 'distribution_channels_other', 'Other Distribution Channel', 'text', 'Custom channel details', NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'products_market', 20),
    (v_brd, 'operational_locations', 'Operational Locations', 'tags', NULL, NULL, '[]'::jsonb, FALSE, TRUE, TRUE, 'products_market', 21),
    (v_brd, 'awards_recognition', 'Awards & Recognition', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 22),
    (v_brd, 'brand_certifications', 'Certifications', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 23),
    (v_brd, 'brand_milestones', 'Brand Milestones', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 24),
    (v_brd, 'strategic_partnerships', 'Strategic Partnerships', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'authority_recognition', 25),
    (v_brd, 'available_for_franchise', 'Available for Franchise', 'boolean', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 26),
    (v_brd, 'available_for_dealership', 'Available for Dealership', 'boolean', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 27),
    (v_brd, 'franchise_inquiry_link', 'Franchise / Dealership Enquiry Link or Email', 'text', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 28),
    (v_brd, 'csr_initiatives', 'CSR / Social Initiatives', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'network_csr', 29),
    (v_brd, 'official_references', 'Official Brand References', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 30),
    (v_brd, 'seo_keywords', 'SEO Keywords', 'tags', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 31),
    (v_brd, 'canonical_url', 'Canonical URL Override', 'text', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 32),
    (v_brd, 'og_image_url', 'Open Graph Image URL Override', 'text', NULL, NULL, '[]'::jsonb, FALSE, FALSE, TRUE, 'sources_seo', 33)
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

  -- DOCTOR / MEDICAL PROFESSIONAL FIELDS
  INSERT INTO public.category_fields (category_id, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_searchable, is_public, section_group, sort_order)
  VALUES
    (v_doc, 'languages_known', 'Languages', 'tags', 'e.g., English, Hindi, Marathi', 'Languages spoken with patients.', '[]'::jsonb, FALSE, FALSE, TRUE, 'basic_personal', 1),
    (v_doc, 'medical_qualification', 'Medical Qualification', 'text', 'e.g., MBBS, MD (General Medicine)', 'Primary medical degree(s) and fellowships.', '["MBBS","MD","MS","BDS","MDS","DM","MCh","DNB","BAMS","BHMS","BUMS","Fellowship"]'::jsonb, TRUE, TRUE, TRUE, 'professional', 2),
    (v_doc, 'specialization', 'Specialization', 'text', 'e.g., Cardiology, Pediatrics, Orthopedics', 'Primary clinical or surgical specialty.', '["General Medicine","Cardiology","Dermatology","Pediatrics","Orthopedics","Gynecology & Obstetrics","Neurology","Ophthalmology","ENT","Psychiatry","Dentistry","General Surgery","Oncology","Gastroenterology","Pulmonology","Urology","Endocrinology","Radiology","Ayurveda","Homeopathy","Other"]'::jsonb, TRUE, TRUE, TRUE, 'professional', 3),
    (v_doc, 'total_experience_years', 'Total Experience (years)', 'number', 'e.g., 12', 'Total years of clinical practice.', '[]'::jsonb, FALSE, FALSE, TRUE, 'professional', 4),
    (v_doc, 'medical_registration_number', 'Medical Registration Number', 'text', 'e.g., MMC-2016/04/1234', 'Reviewed by administrators; does not automatically grant a Verified badge.', '[]'::jsonb, TRUE, FALSE, FALSE, 'professional_private', 5),
    (v_doc, 'medical_registration_council', 'Medical Registration Council', 'text', 'e.g., National Medical Commission (NMC) / Maharashtra Medical Council', 'Issuing state or national medical council reviewed by administrators.', '[]'::jsonb, TRUE, FALSE, FALSE, 'professional_private', 6),
    (v_doc, 'hospital_clinic_name', 'Hospital or Clinic Name', 'text', 'e.g., Apollo Hospitals / Care Clinic', 'Primary hospital, nursing home, or clinic name.', '[]'::jsonb, TRUE, TRUE, TRUE, 'practice', 7),
    (v_doc, 'current_designation', 'Current Designation', 'text', 'e.g., Senior Consultant Cardiologist', 'Clinical position at the hospital or clinic.', '[]'::jsonb, FALSE, TRUE, TRUE, 'practice', 8),
    (v_doc, 'practice_city', 'Practice City', 'text', 'e.g., Nagpur', 'City where the hospital or clinic is located.', '[]'::jsonb, FALSE, TRUE, TRUE, 'practice', 9),
    (v_doc, 'consultation_mode', 'Consultation Mode', 'select', 'Select consultation mode', 'Available patient consultation format.', '["Online","Offline","Both"]'::jsonb, TRUE, TRUE, TRUE, 'practice', 10),
    (v_doc, 'achievements_summary', 'Achievements', 'textarea', 'Awards, Recognitions, Research, Notable Contributions', 'Single summary of honors, research papers, or notable clinical contributions.', '[]'::jsonb, FALSE, TRUE, TRUE, 'achievements', 11),
    (v_doc, 'books_publications', 'Books / Publications', 'tags', NULL, 'Published medical books, monographs, or clinical guides.', '[]'::jsonb, FALSE, FALSE, TRUE, 'publications', 12),
    (v_doc, 'available_for_collaboration', 'Available for Collaboration', 'boolean', NULL, 'Whether available for medical talks, camps, or media collaborations.', '[]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 13),
    (v_doc, 'collaboration_types', 'Collaboration Types', 'tags', NULL, 'Selected collaboration formats when available.', '["Guest Lecture","Podcast","Webinar","Health Camp","Conference","Other"]'::jsonb, FALSE, FALSE, TRUE, 'collaboration', 14),
    (v_doc, 'declaration_accepted', 'Declaration Accepted', 'boolean', NULL, 'Author confirmation prior to editorial submission.', '[]'::jsonb, TRUE, FALSE, FALSE, 'declaration', 15)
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
