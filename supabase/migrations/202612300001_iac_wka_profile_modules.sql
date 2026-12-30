-- =============================================================================
-- BizNexpedia Migration: IAC & WKA Complete Profile Modules
-- File: 202612300001_iac_wka_profile_modules.sql
-- Safe, idempotent & forward-only:
--   * Adds independent categories:
--       - IAC (iac): Influencers, Artists & Celebrities
--       - WKA (wka): Wonder Kids & Young Achievers
--   * Preserves all existing categories (IND, BIZ, BRD, ORG, INS, DOC)
--   * Adds profile_subcategories governance table for searchable dropdowns,
--     admin category CRUD, and admin approval of "Other -> Specify Category"
--     without automatically publishing unapproved custom categories
--   * Seeds IAC (17 options incl. DJ & Salon and Makeup Industry; excludes
--     Makeup Artist & Hair Stylist) and WKA (17 talent options)
--   * Seeds IAC & WKA category_fields with strict is_public = FALSE on:
--       - Unapproved custom_category fields
--       - WKA Parent / Guardian Consent private fields
--       - Editorial declaration checkboxes
-- =============================================================================

-- 1. Register Independent Categories (IAC & WKA)
INSERT INTO public.categories (
  slug, name, singular_name, description, icon, id_prefix,
  is_paid_required, default_plan_amount_paise, validity_days, sort_order, is_active
)
VALUES
  (
    'iac',
    'Influencers, Artists & Celebrities',
    'Influencer, Artist & Celebrity',
    'Encyclopedia profiles for actors, creators, musicians, dancers, painters, salon & makeup leaders, fashion designers, authors, speakers, athletes, record holders, DJs, and public figures.',
    'Sparkles',
    'IAC',
    FALSE,
    0,
    365,
    7,
    TRUE
  ),
  (
    'wka',
    'Wonder Kids & Young Achievers',
    'Wonder Kid & Young Achiever',
    'Encyclopedia profiles celebrating young prodigies, child innovators, record holders, scholars, athletes, young authors, artists, and exceptional achievers.',
    'Trophy',
    'WKA',
    FALSE,
    0,
    365,
    8,
    TRUE
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  singular_name = EXCLUDED.singular_name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE;

-- 2. Subcategories & Custom Category Request Governance Table
CREATE TABLE IF NOT EXISTS public.profile_subcategories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  slug TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  requested_by_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  requested_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_profile_subcategories_cat_status
  ON public.profile_subcategories(category_id, status, is_active, sort_order);

CREATE INDEX IF NOT EXISTS idx_profile_subcategories_requested_profile
  ON public.profile_subcategories(requested_profile_id)
  WHERE requested_profile_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_profile_subcategories_updated_at ON public.profile_subcategories;
CREATE TRIGGER trg_profile_subcategories_updated_at
  BEFORE UPDATE ON public.profile_subcategories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profile_subcategories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read approved active subcategories" ON public.profile_subcategories;
CREATE POLICY "Public read approved active subcategories"
  ON public.profile_subcategories FOR SELECT
  TO anon
  USING (status = 'approved' AND is_active = TRUE);

DROP POLICY IF EXISTS "Authenticated read approved or own requested subcategories" ON public.profile_subcategories;
CREATE POLICY "Authenticated read approved or own requested subcategories"
  ON public.profile_subcategories FOR SELECT
  TO authenticated
  USING (
    (status = 'approved' AND is_active = TRUE)
    OR requested_by_user_id = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

DROP POLICY IF EXISTS "Contributors submit pending custom subcategories" ON public.profile_subcategories;
CREATE POLICY "Contributors submit pending custom subcategories"
  ON public.profile_subcategories FOR INSERT
  TO authenticated
  WITH CHECK (
    status = 'pending'
    AND is_active = FALSE
    AND requested_by_user_id = (SELECT auth.uid())
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS "Admins manage all subcategories" ON public.profile_subcategories;
CREATE POLICY "Admins manage all subcategories"
  ON public.profile_subcategories FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

REVOKE ALL ON TABLE public.profile_subcategories FROM PUBLIC;
GRANT SELECT ON TABLE public.profile_subcategories TO anon;
GRANT SELECT, INSERT ON TABLE public.profile_subcategories TO authenticated;
GRANT ALL ON TABLE public.profile_subcategories TO service_role;

-- 3. Seed IAC & WKA Subcategories and Category Fields
DO $$
DECLARE
  v_iac UUID;
  v_wka UUID;
BEGIN
  SELECT id INTO v_iac FROM public.categories WHERE slug = 'iac';
  SELECT id INTO v_wka FROM public.categories WHERE slug = 'wka';

  IF v_iac IS NULL OR v_wka IS NULL THEN
    RAISE EXCEPTION 'IAC or WKA category missing after upsert';
  END IF;

  -- Remove/deactivate obsolete Makeup Artist & Hair Stylist options if present
  DELETE FROM public.profile_subcategories
  WHERE category_id = v_iac
    AND slug IN ('makeup-artist', 'hair-stylist');

  -- Seed IAC Professional Category options (with DJ added & Salon and Makeup Industry replacing old options)
  INSERT INTO public.profile_subcategories (category_id, label, slug, status, is_active, sort_order)
  VALUES
    (v_iac, 'Actor / Actress', 'actor-actress', 'approved', TRUE, 1),
    (v_iac, 'Influencer / Content Creator', 'influencer-content-creator', 'approved', TRUE, 2),
    (v_iac, 'Singer / Musician', 'singer-musician', 'approved', TRUE, 3),
    (v_iac, 'Dancer', 'dancer', 'approved', TRUE, 4),
    (v_iac, 'Artist / Painter', 'artist-painter', 'approved', TRUE, 5),
    (v_iac, 'Salon and Makeup Industry', 'salon-and-makeup-industry', 'approved', TRUE, 6),
    (v_iac, 'Fashion Designer', 'fashion-designer', 'approved', TRUE, 7),
    (v_iac, 'Model', 'model', 'approved', TRUE, 8),
    (v_iac, 'Photographer', 'photographer', 'approved', TRUE, 9),
    (v_iac, 'Instrument Player', 'instrument-player', 'approved', TRUE, 10),
    (v_iac, 'Anchor / Host', 'anchor-host', 'approved', TRUE, 11),
    (v_iac, 'Author / Writer', 'author-writer', 'approved', TRUE, 12),
    (v_iac, 'Motivational Speaker', 'motivational-speaker', 'approved', TRUE, 13),
    (v_iac, 'Athlete / Sports Personality', 'athlete-sports-personality', 'approved', TRUE, 14),
    (v_iac, 'Public Figure', 'public-figure', 'approved', TRUE, 15),
    (v_iac, 'Guinness World Record Holder', 'guinness-world-record-holder', 'approved', TRUE, 16),
    (v_iac, 'DJ', 'dj', 'approved', TRUE, 17)
  ON CONFLICT (category_id, slug) DO UPDATE SET
    label = EXCLUDED.label,
    status = 'approved',
    is_active = TRUE,
    sort_order = EXCLUDED.sort_order;

  -- Seed WKA Talent / Achievement Category options
  INSERT INTO public.profile_subcategories (category_id, label, slug, status, is_active, sort_order)
  VALUES
    (v_wka, 'Academic Excellence', 'academic-excellence', 'approved', TRUE, 1),
    (v_wka, 'Sports', 'sports', 'approved', TRUE, 2),
    (v_wka, 'Singing / Music', 'singing-music', 'approved', TRUE, 3),
    (v_wka, 'Instrument Playing', 'instrument-playing', 'approved', TRUE, 4),
    (v_wka, 'Dance', 'dance', 'approved', TRUE, 5),
    (v_wka, 'Drawing / Painting / Art', 'drawing-painting-art', 'approved', TRUE, 6),
    (v_wka, 'Acting / Entertainment', 'acting-entertainment', 'approved', TRUE, 7),
    (v_wka, 'Science & Technology', 'science-technology', 'approved', TRUE, 8),
    (v_wka, 'Innovation & Invention', 'innovation-invention', 'approved', TRUE, 9),
    (v_wka, 'Coding / Robotics', 'coding-robotics', 'approved', TRUE, 10),
    (v_wka, 'Literature / Writing', 'literature-writing', 'approved', TRUE, 11),
    (v_wka, 'Public Speaking', 'public-speaking', 'approved', TRUE, 12),
    (v_wka, 'Entrepreneurship', 'entrepreneurship', 'approved', TRUE, 13),
    (v_wka, 'Social Achievement', 'social-achievement', 'approved', TRUE, 14),
    (v_wka, 'Exceptional Talent', 'exceptional-talent', 'approved', TRUE, 15),
    (v_wka, 'National Record Holder', 'national-record-holder', 'approved', TRUE, 16),
    (v_wka, 'World Record Holder', 'world-record-holder', 'approved', TRUE, 17)
  ON CONFLICT (category_id, slug) DO UPDATE SET
    label = EXCLUDED.label,
    status = 'approved',
    is_active = TRUE,
    sort_order = EXCLUDED.sort_order;

  -- Seed IAC Category Fields (8 structured sections; no prohibited fields)
  INSERT INTO public.category_fields (
    category_id, field_key, label, field_type, placeholder, help_text, options_json,
    is_required, is_searchable, is_public, section_group, sort_order
  )
  VALUES
    (v_iac, 'popular_name', 'Popular / Professional Name', 'text', 'e.g., Stage name or known screen name', 'Optional widely recognized name.', '[]'::jsonb, FALSE, TRUE, TRUE, 'basic', 1),
    (v_iac, 'professional_category', 'Professional Category', 'select', 'Select professional category', 'Primary public creative or celebrity discipline.', '["Actor / Actress","Influencer / Content Creator","Singer / Musician","Dancer","Artist / Painter","Salon and Makeup Industry","Fashion Designer","Model","Photographer","Instrument Player","Anchor / Host","Author / Writer","Motivational Speaker","Athlete / Sports Personality","Public Figure","Guinness World Record Holder","DJ","Other"]'::jsonb, TRUE, TRUE, TRUE, 'basic', 2),
    (v_iac, 'custom_category', 'Specify Category (Pending Admin Approval)', 'text', 'Enter custom professional category', 'Submitted for Admin approval when Other is selected; never publicly published until approved.', '[]'::jsonb, FALSE, FALSE, FALSE, 'basic_private', 3),
    (v_iac, 'approved_custom_category', 'Approved Custom Category', 'text', NULL, 'Admin-approved public category label.', '[]'::jsonb, FALSE, TRUE, TRUE, 'basic', 4),
    (v_iac, 'short_intro', 'Short Introduction', 'textarea', 'Concise encyclopedia introduction...', 'Required 1–3 sentence introduction.', '[]'::jsonb, TRUE, TRUE, TRUE, 'about', 5),
    (v_iac, 'area_of_expertise', 'Area of Expertise', 'text', 'e.g., Classical Vocalist, Film Choreography, Editorial Fashion', 'Primary specialization or creative discipline.', '[]'::jsonb, TRUE, TRUE, TRUE, 'about', 6),
    (v_iac, 'known_for', 'Known For', 'text', 'e.g., Landmark films, albums, record titles, signature campaigns', 'Notable signature recognition.', '[]'::jsonb, FALSE, TRUE, TRUE, 'about', 7),
    (v_iac, 'professional_journey', 'Professional Journey', 'textarea', 'Key career phases, breakthroughs, and milestones...', 'Long-form career narrative.', '[]'::jsonb, FALSE, FALSE, TRUE, 'about', 8),
    (v_iac, 'featured_work', 'Featured Work', 'tags', NULL, 'Repeatable featured works with title, optional description, image, and reference link.', '[]'::jsonb, FALSE, FALSE, TRUE, 'featured_work', 9),
    (v_iac, 'achievements_recognition', 'Achievements & Recognition', 'tags', NULL, 'Repeatable awards, honors, certificates, and reference links.', '[]'::jsonb, FALSE, FALSE, TRUE, 'achievements', 10),
    (v_iac, 'media_publications', 'Media & Publications', 'tags', NULL, 'Repeatable interviews, features, books, or editorial coverage (no video links).', '[]'::jsonb, FALSE, FALSE, TRUE, 'media', 11),
    (v_iac, 'professional_links', 'Professional Links', 'tags', NULL, 'Profile and channel links only (Official Website, Instagram, Facebook, LinkedIn, YouTube Channel, Other Link).', '[]'::jsonb, FALSE, FALSE, TRUE, 'links', 12),
    (v_iac, 'seo_keywords', 'Keywords', 'tags', 'e.g., Bollywood singer, classical artist, Mumbai DJ', 'Optional comma-separated SEO keywords.', '[]'::jsonb, FALSE, FALSE, TRUE, 'seo', 13),
    (v_iac, 'declaration_accepted', 'Information Accuracy Declaration', 'boolean', NULL, 'Mandatory contributor accuracy confirmation prior to submission.', '[]'::jsonb, TRUE, FALSE, FALSE, 'declaration', 14)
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

  -- Seed WKA Category Fields (8 structured sections; Section 7 Guardian strictly is_public = FALSE)
  INSERT INTO public.category_fields (
    category_id, field_key, label, field_type, placeholder, help_text, options_json,
    is_required, is_searchable, is_public, section_group, sort_order
  )
  VALUES
    (v_wka, 'popular_name', 'Popular Name', 'text', 'e.g., Stage or prodigy name (optional)', 'Optional widely recognized name.', '[]'::jsonb, FALSE, TRUE, TRUE, 'basic', 1),
    (v_wka, 'talent_category', 'Talent / Achievement Category', 'select', 'Select talent category', 'Primary area of young achievement or prodigy.', '["Academic Excellence","Sports","Singing / Music","Instrument Playing","Dance","Drawing / Painting / Art","Acting / Entertainment","Science & Technology","Innovation & Invention","Coding / Robotics","Literature / Writing","Public Speaking","Entrepreneurship","Social Achievement","Exceptional Talent","National Record Holder","World Record Holder","Other"]'::jsonb, TRUE, TRUE, TRUE, 'basic', 2),
    (v_wka, 'custom_category', 'Specify Category (Pending Admin Approval)', 'text', 'Enter custom talent category', 'Submitted for Admin approval when Other is selected; hidden publicly until approved.', '[]'::jsonb, FALSE, FALSE, FALSE, 'basic_private', 3),
    (v_wka, 'approved_custom_category', 'Approved Custom Category', 'text', NULL, 'Admin-approved public talent category label.', '[]'::jsonb, FALSE, TRUE, TRUE, 'basic', 4),
    (v_wka, 'birth_year', 'Birth Year', 'year', 'Select birth year', 'Year of birth for the young achiever.', '[]'::jsonb, TRUE, TRUE, TRUE, 'basic', 5),
    (v_wka, 'short_intro', 'Short Introduction', 'textarea', 'Brief introduction celebrating key milestone...', 'Required concise introduction.', '[]'::jsonb, TRUE, TRUE, TRUE, 'about', 6),
    (v_wka, 'area_of_excellence', 'Area of Excellence', 'text', 'e.g., Junior Chess Grandmaster, Robotics Prototyping, Classical Violin', 'Primary domain of exceptional talent.', '[]'::jsonb, TRUE, TRUE, TRUE, 'about', 7),
    (v_wka, 'key_skills', 'Key Skills / Talent', 'tags', 'e.g., Mental Arithmetic, Classical Raga, Python Robotics', 'Highlighted skills and talents.', '[]'::jsonb, FALSE, TRUE, TRUE, 'about', 8),
    (v_wka, 'talent_journey', 'Talent Journey', 'textarea', 'How the young achiever discovered and nurtured their talent...', 'Optional talent journey narrative.', '[]'::jsonb, FALSE, FALSE, TRUE, 'about', 9),
    (v_wka, 'future_aspirations', 'Future Aspirations', 'textarea', 'Goals and future vision...', 'Optional future aspirations statement.', '[]'::jsonb, FALSE, FALSE, TRUE, 'about', 10),
    (v_wka, 'achievements_recognition', 'Achievements & Recognition', 'tags', NULL, 'Repeatable awards, competitions, ranks, records, and certificate images.', '[]'::jsonb, FALSE, FALSE, TRUE, 'achievements', 11),
    (v_wka, 'talent_showcase', 'Talent Showcase', 'tags', NULL, 'Repeatable showcase works, paintings, projects, medals, or record certificates.', '[]'::jsonb, FALSE, FALSE, TRUE, 'showcase', 12),
    (v_wka, 'media_publications', 'Media & Publications', 'tags', NULL, 'Repeatable news articles, features, or publications (no video links).', '[]'::jsonb, FALSE, FALSE, TRUE, 'media', 13),

    -- Section 7: Parent / Guardian Consent (STRICTLY PRIVATE: is_public = FALSE, is_searchable = FALSE)
    (v_wka, 'guardian_name', 'Parent / Guardian Name', 'text', 'Full name of parent or legal guardian', 'Private compliance record visible only to owner and administrators.', '[]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 14),
    (v_wka, 'guardian_relationship', 'Relationship', 'select', 'Select relationship', 'Relationship to the young achiever.', '["Father","Mother","Legal Guardian","Other"]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 15),
    (v_wka, 'guardian_relationship_other', 'Specify Relationship', 'text', 'Specify relationship', 'Mandatory if relationship is Other.', '[]'::jsonb, FALSE, FALSE, FALSE, 'guardian_private', 16),
    (v_wka, 'guardian_email', 'Guardian Email Address', 'email', 'guardian@example.com', 'Private guardian email; never displayed publicly.', '[]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 17),
    (v_wka, 'guardian_mobile', 'Guardian Mobile Number', 'phone', '10-digit mobile number', 'Private guardian phone number; never displayed publicly.', '[]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 18),
    (v_wka, 'guardian_profile_consent', 'Profile Publication Consent', 'boolean', NULL, 'Mandatory parent/guardian consent for profile publication.', '[]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 19),
    (v_wka, 'guardian_image_consent', 'Image Publication Consent', 'boolean', NULL, 'Mandatory parent/guardian consent for publishing images.', '[]'::jsonb, TRUE, FALSE, FALSE, 'guardian_private', 20),

    (v_wka, 'seo_keywords', 'Keywords', 'tags', 'e.g., child prodigy, science Olympiad winner, young innovator', 'Optional comma-separated SEO keywords.', '[]'::jsonb, FALSE, FALSE, TRUE, 'seo', 21),
    (v_wka, 'declaration_accepted', 'Information Accuracy Declaration', 'boolean', NULL, 'Mandatory accuracy confirmation prior to submission.', '[]'::jsonb, TRUE, FALSE, FALSE, 'declaration', 22)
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
