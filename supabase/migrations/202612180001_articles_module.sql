-- =============================================================================
-- BizNexpedia Article & Knowledge Publishing Module Migration
-- File: 202612180001_articles_module.sql
-- Notes:
--   * Strictly additive migration; preserves all existing profiles/reviews tables.
--   * Enforces independent editorial_status and publication_status on articles.
--   * Public visitors read only approved+published articles; never drafts/notes.
--   * Free authenticated users can rate, review, comment, reply, and report.
--   * Article creation/publishing restricted to staff & optional approved authors.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TAXONOMY & AUTHORSHIP TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.article_categories (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.article_tags (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.article_authors (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  credentials TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  is_approved_author BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- -----------------------------------------------------------------------------
-- 2. CORE ARTICLES, TAGS, REVISIONS & EVENTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.articles (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT NOT NULL DEFAULT '',
  category_id UUID REFERENCES public.article_categories(id) ON DELETE SET NULL,
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  author_profile_id UUID REFERENCES public.article_authors(id) ON DELETE SET NULL,
  references_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_reading_minutes INTEGER NOT NULL DEFAULT 1 CHECK (estimated_reading_minutes >= 1),
  editorial_status public.editorial_status_type NOT NULL DEFAULT 'draft',
  publication_status public.publication_status_type NOT NULL DEFAULT 'unpublished',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  featured_rank INTEGER,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rejected_reason TEXT,
  editor_notes TEXT NOT NULL DEFAULT '',
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  rating_average NUMERIC(3, 2) NOT NULL DEFAULT 0.00,
  rating_count INTEGER NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  comment_count INTEGER NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  search_vector TSVECTOR,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_article_published_requires_approved CHECK (
    publication_status <> 'published'::public.publication_status_type
    OR (
      editorial_status = 'approved'::public.editorial_status_type
      AND deleted_at IS NULL
    )
  )
);

CREATE TABLE IF NOT EXISTS public.article_tag_relations (
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.article_tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (article_id, tag_id)
);

CREATE TABLE IF NOT EXISTS public.article_revisions (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
  reason TEXT NOT NULL DEFAULT 'save',
  snapshot_json JSONB NOT NULL,
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (article_id, revision_number)
);

CREATE TABLE IF NOT EXISTS public.article_events (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- -----------------------------------------------------------------------------
-- 3. ARTICLE VIEWS, RATINGS, REVIEWS, COMMENTS & REPORTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.article_views (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  viewer_hash TEXT NOT NULL DEFAULT '',
  is_bot BOOLEAN NOT NULL DEFAULT FALSE,
  read_duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (read_duration_seconds >= 0 AND read_duration_seconds <= 14400),
  referrer TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.article_ratings (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (article_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.article_reviews (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  rating_id UUID REFERENCES public.article_ratings(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'hidden', 'rejected')),
  moderated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  moderation_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (article_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.article_comments (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.article_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'hidden', 'rejected')),
  moderated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  moderation_note TEXT NOT NULL DEFAULT '',
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.article_comment_reports (
  id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.article_comments(id) ON DELETE CASCADE,
  reporter_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (comment_id, reporter_user_id)
);

-- -----------------------------------------------------------------------------
-- 4. INDEXES & SEARCH TRIGGERS
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_articles_pub_recent
  ON public.articles (is_featured DESC, published_at DESC NULLS LAST)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_pub_popular
  ON public.articles (view_count DESC, rating_average DESC)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_pub_category
  ON public.articles (category_id, published_at DESC NULLS LAST)
  WHERE publication_status = 'published' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_editorial_status
  ON public.articles (editorial_status, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_author
  ON public.articles (author_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_articles_search_vector
  ON public.articles USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_article_tag_rel_tag
  ON public.article_tag_relations (tag_id, article_id);

CREATE INDEX IF NOT EXISTS idx_article_revisions_article
  ON public.article_revisions (article_id, revision_number DESC);

CREATE INDEX IF NOT EXISTS idx_article_events_article
  ON public.article_events (article_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_article_views_article_date
  ON public.article_views (article_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_article_reviews_article_status
  ON public.article_reviews (article_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_article_comments_article_status
  ON public.article_comments (article_id, status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_article_comments_parent
  ON public.article_comments (parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_article_comment_reports_status
  ON public.article_comment_reports (status, created_at DESC);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_article_categories_updated_at ON public.article_categories;
CREATE TRIGGER trg_article_categories_updated_at
  BEFORE UPDATE ON public.article_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_article_authors_updated_at ON public.article_authors;
CREATE TRIGGER trg_article_authors_updated_at
  BEFORE UPDATE ON public.article_authors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_articles_updated_at ON public.articles;
CREATE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_article_ratings_updated_at ON public.article_ratings;
CREATE TRIGGER trg_article_ratings_updated_at
  BEFORE UPDATE ON public.article_ratings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_article_reviews_updated_at ON public.article_reviews;
CREATE TRIGGER trg_article_reviews_updated_at
  BEFORE UPDATE ON public.article_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_article_comments_updated_at ON public.article_comments;
CREATE TRIGGER trg_article_comments_updated_at
  BEFORE UPDATE ON public.article_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Full-text search vector trigger
CREATE OR REPLACE FUNCTION public.articles_search_vector_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.search_vector :=
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(NEW.subtitle, '') || ' ' || COALESCE(NEW.summary, '')), 'B') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('english', pg_catalog.regexp_replace(COALESCE(NEW.content_html, ''), '<[^>]+>', ' ', 'g')), 'C');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.articles_search_vector_trigger() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_articles_search_vector ON public.articles;
CREATE TRIGGER trg_articles_search_vector
  BEFORE INSERT OR UPDATE OF title, subtitle, summary, content_html
  ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.articles_search_vector_trigger();

-- Rating & Review & Comment aggregate sync triggers
CREATE OR REPLACE FUNCTION public.sync_article_rating_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_article_id UUID := COALESCE(NEW.article_id, OLD.article_id);
BEGIN
  UPDATE public.articles
  SET
    rating_count = (SELECT COUNT(*)::INTEGER FROM public.article_ratings WHERE article_id = v_article_id),
    rating_average = COALESCE((SELECT ROUND(AVG(rating)::NUMERIC, 2) FROM public.article_ratings WHERE article_id = v_article_id), 0.00)
  WHERE id = v_article_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_article_rating_stats() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_article_rating_stats ON public.article_ratings;
CREATE TRIGGER trg_sync_article_rating_stats
  AFTER INSERT OR UPDATE OR DELETE ON public.article_ratings
  FOR EACH ROW EXECUTE FUNCTION public.sync_article_rating_stats();

CREATE OR REPLACE FUNCTION public.sync_article_review_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_article_id UUID := COALESCE(NEW.article_id, OLD.article_id);
BEGIN
  UPDATE public.articles
  SET review_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.article_reviews
    WHERE article_id = v_article_id AND status = 'approved'
  )
  WHERE id = v_article_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_article_review_count() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_article_review_count ON public.article_reviews;
CREATE TRIGGER trg_sync_article_review_count
  AFTER INSERT OR UPDATE OR DELETE ON public.article_reviews
  FOR EACH ROW EXECUTE FUNCTION public.sync_article_review_count();

CREATE OR REPLACE FUNCTION public.sync_article_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_article_id UUID := COALESCE(NEW.article_id, OLD.article_id);
BEGIN
  UPDATE public.articles
  SET comment_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.article_comments
    WHERE article_id = v_article_id AND status = 'approved' AND is_deleted = FALSE
  )
  WHERE id = v_article_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_article_comment_count() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_article_comment_count ON public.article_comments;
CREATE TRIGGER trg_sync_article_comment_count
  AFTER INSERT OR UPDATE OR DELETE ON public.article_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_article_comment_count();

-- -----------------------------------------------------------------------------
-- 5. SECURITY DEFINER AUTHORIZATION & PUBLIC DISCOVERY FUNCTIONS
-- -----------------------------------------------------------------------------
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

CREATE OR REPLACE FUNCTION public.can_author_articles()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_editorial_staff() OR public.is_approved_article_author();
$$;

REVOKE ALL ON FUNCTION public.can_author_articles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_author_articles() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_published_article(p_article_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.articles a
    WHERE a.id = p_article_id
      AND a.publication_status = 'published'::public.publication_status_type
      AND a.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_published_article(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_published_article(UUID) TO anon, authenticated, service_role;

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
  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured OR NEW.featured_rank IS DISTINCT FROM OLD.featured_rank THEN
    RAISE EXCEPTION 'Unauthorized modification of featured settings';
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

DROP TRIGGER IF EXISTS trg_guard_article_privileged_columns ON public.articles;
CREATE TRIGGER trg_guard_article_privileged_columns
  BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.guard_article_privileged_columns();

CREATE OR REPLACE FUNCTION public.record_article_view(
  p_article_id UUID,
  p_viewer_hash TEXT DEFAULT '',
  p_is_bot BOOLEAN DEFAULT FALSE,
  p_read_seconds INTEGER DEFAULT 0,
  p_referrer TEXT DEFAULT '',
  p_user_agent TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_safe_seconds INTEGER := LEAST(GREATEST(COALESCE(p_read_seconds, 0), 0), 14400);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.articles
    WHERE id = p_article_id
      AND publication_status = 'published'::public.publication_status_type
      AND deleted_at IS NULL
  ) THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.article_views (
    article_id, viewer_hash, is_bot, read_duration_seconds, referrer, user_agent
  )
  VALUES (
    p_article_id,
    LEFT(COALESCE(p_viewer_hash, ''), 64),
    COALESCE(p_is_bot, FALSE),
    v_safe_seconds,
    LEFT(COALESCE(p_referrer, ''), 500),
    LEFT(COALESCE(p_user_agent, ''), 300)
  );

  IF NOT COALESCE(p_is_bot, FALSE) AND v_safe_seconds = 0 THEN
    UPDATE public.articles
    SET view_count = view_count + 1
    WHERE id = p_article_id
      AND publication_status = 'published'::public.publication_status_type
      AND deleted_at IS NULL;
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.record_article_view(UUID, TEXT, BOOLEAN, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_article_view(UUID, TEXT, BOOLEAN, INTEGER, TEXT, TEXT) TO service_role;

-- Safe Public Discovery RPC (omits private notes, author_id/moderation fields)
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
        WHEN c.id IS NOT NULL THEN pg_catalog.jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name)
        ELSE NULL
      END AS category_json,
      pg_catalog.jsonb_build_object(
        'display_name', COALESCE(aa.display_name, up.full_name, 'BizNexpedia Editorial'),
        'credentials', COALESCE(aa.credentials, ''),
        'avatar_url', COALESCE(NULLIF(aa.avatar_url, ''), up.avatar_url, '')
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
    LEFT JOIN public.article_authors aa ON aa.id = a.author_profile_id
    LEFT JOIN public.user_profiles up ON up.id = a.author_id
    WHERE a.publication_status = 'published'::public.publication_status_type
      AND a.deleted_at IS NULL
      AND (
        p_category_slug IS NULL OR p_category_slug = '' OR p_category_slug = 'all'
        OR c.slug = p_category_slug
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
      WHEN c.id IS NOT NULL THEN pg_catalog.jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name)
      ELSE NULL
    END AS category_json,
    pg_catalog.jsonb_build_object(
      'display_name', COALESCE(aa.display_name, up.full_name, 'BizNexpedia Editorial'),
      'credentials', COALESCE(aa.credentials, ''),
      'bio', COALESCE(aa.bio, ''),
      'avatar_url', COALESCE(NULLIF(aa.avatar_url, ''), up.avatar_url, '')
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
  LEFT JOIN public.article_authors aa ON aa.id = a.author_profile_id
  LEFT JOIN public.user_profiles up ON up.id = a.author_id
  WHERE a.slug = p_slug
    AND a.publication_status = 'published'::public.publication_status_type
    AND a.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_article_by_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_by_slug(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_article_reviews(
  p_article_id UUID,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  article_id UUID,
  user_id UUID,
  rating SMALLINT,
  title TEXT,
  body TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  reviewer_name TEXT,
  reviewer_avatar TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id,
    r.article_id,
    r.user_id,
    r.rating,
    r.title,
    r.body,
    r.status,
    r.created_at,
    r.updated_at,
    COALESCE(NULLIF(up.full_name, ''), 'BizNexpedia Member') AS reviewer_name,
    up.avatar_url AS reviewer_avatar
  FROM public.article_reviews r
  LEFT JOIN public.user_profiles up ON up.id = r.user_id
  WHERE r.article_id = p_article_id
    AND r.status = 'approved'
    AND public.is_published_article(p_article_id)
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.get_public_article_reviews(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_reviews(UUID, INTEGER) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_article_comments(
  p_article_id UUID,
  p_limit INTEGER DEFAULT 200
)
RETURNS TABLE (
  id UUID,
  article_id UUID,
  user_id UUID,
  parent_id UUID,
  body TEXT,
  status TEXT,
  is_deleted BOOLEAN,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  author_name TEXT,
  author_avatar TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.id,
    c.article_id,
    c.user_id,
    c.parent_id,
    c.body,
    c.status,
    c.is_deleted,
    c.edited_at,
    c.created_at,
    COALESCE(NULLIF(up.full_name, ''), 'BizNexpedia Reader') AS author_name,
    up.avatar_url AS author_avatar
  FROM public.article_comments c
  LEFT JOIN public.user_profiles up ON up.id = c.user_id
  WHERE c.article_id = p_article_id
    AND c.status = 'approved'
    AND c.is_deleted = FALSE
    AND public.is_published_article(p_article_id)
  ORDER BY c.created_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 300);
$$;

REVOKE ALL ON FUNCTION public.get_public_article_comments(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_article_comments(UUID, INTEGER) TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. RLS ENABLEMENT, LEAST-PRIVILEGE GRANTS & POLICIES
-- -----------------------------------------------------------------------------
ALTER TABLE public.article_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_tag_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_comment_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.article_categories,
  public.article_tags,
  public.article_authors,
  public.articles,
  public.article_tag_relations,
  public.article_revisions,
  public.article_events,
  public.article_views,
  public.article_ratings,
  public.article_reviews,
  public.article_comments,
  public.article_comment_reports
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.article_categories, public.article_tags, public.article_tag_relations TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.article_categories,
  public.article_tags,
  public.article_authors,
  public.articles,
  public.article_tag_relations,
  public.article_ratings,
  public.article_reviews,
  public.article_comments
TO authenticated;

GRANT SELECT, INSERT ON TABLE public.article_comment_reports TO authenticated;
GRANT SELECT ON TABLE public.article_revisions, public.article_events, public.article_views TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.article_categories,
  public.article_tags,
  public.article_authors,
  public.articles,
  public.article_tag_relations,
  public.article_revisions,
  public.article_events,
  public.article_views,
  public.article_ratings,
  public.article_reviews,
  public.article_comments,
  public.article_comment_reports
TO service_role;

-- Policies: article_categories
CREATE POLICY "Public read active article categories"
  ON public.article_categories FOR SELECT TO anon, authenticated
  USING (is_active = TRUE OR (SELECT public.is_editorial_staff()));

CREATE POLICY "Admins manage article categories"
  ON public.article_categories FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- Policies: article_tags
CREATE POLICY "Public read article tags"
  ON public.article_tags FOR SELECT TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Editorial staff manage article tags"
  ON public.article_tags FOR ALL TO authenticated
  USING ((SELECT public.is_editorial_staff()))
  WITH CHECK ((SELECT public.is_editorial_staff()));

-- Policies: article_authors
CREATE POLICY "Users view own or admin views article authors"
  ON public.article_authors FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_editorial_staff()));

CREATE POLICY "Admins manage article authors"
  ON public.article_authors FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- Policies: articles (drafts strictly private to author + staff)
CREATE POLICY "Author and editorial staff read articles"
  ON public.articles FOR SELECT TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    OR (SELECT public.is_editorial_staff())
  );

CREATE POLICY "Authorized authors create article drafts"
  ON public.articles FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.can_author_articles())
    AND author_id = (SELECT auth.uid())
    AND editorial_status = 'draft'::public.editorial_status_type
    AND publication_status = 'unpublished'::public.publication_status_type
    AND is_featured = FALSE
    AND published_at IS NULL
    AND published_by IS NULL
    AND deleted_at IS NULL
  );

CREATE POLICY "Authors update own editable articles or staff updates"
  ON public.articles FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR (
      (SELECT public.can_author_articles())
      AND author_id = (SELECT auth.uid())
      AND editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  )
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR (
      (SELECT public.can_author_articles())
      AND author_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Admins delete articles"
  ON public.articles FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- Policies: article_tag_relations
CREATE POLICY "Public read published article tags"
  ON public.article_tag_relations FOR SELECT TO anon, authenticated
  USING (
    (SELECT public.is_published_article(article_id))
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND (a.author_id = (SELECT auth.uid()) OR (SELECT public.is_editorial_staff()))
    )
  );

CREATE POLICY "Authorized authors manage article tag relations"
  ON public.article_tag_relations FOR ALL TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  )
  WITH CHECK (
    (SELECT public.is_editorial_staff())
    OR EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id AND a.author_id = (SELECT auth.uid())
        AND a.editorial_status IN ('draft'::public.editorial_status_type, 'changes_requested'::public.editorial_status_type)
    )
  );

-- Policies: article_revisions & article_events & article_views
CREATE POLICY "Authors and staff read article revisions"
  ON public.article_revisions FOR SELECT TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR EXISTS (SELECT 1 FROM public.articles a WHERE a.id = article_id AND a.author_id = (SELECT auth.uid()))
  );

CREATE POLICY "Authors and staff read article events"
  ON public.article_events FOR SELECT TO authenticated
  USING (
    (SELECT public.is_editorial_staff())
    OR EXISTS (SELECT 1 FROM public.articles a WHERE a.id = article_id AND a.author_id = (SELECT auth.uid()))
  );

CREATE POLICY "Only admins read raw article views"
  ON public.article_views FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

-- Policies: article_ratings (1 per user per article)
CREATE POLICY "Authenticated read own or admin reads article ratings"
  ON public.article_ratings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Authenticated rate published articles"
  ON public.article_ratings FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND rating BETWEEN 1 AND 5
    AND (SELECT public.is_published_article(article_id))
  );

CREATE POLICY "Users update own article rating"
  ON public.article_ratings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND rating BETWEEN 1 AND 5);

CREATE POLICY "Users delete own article rating or admin"
  ON public.article_ratings FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Policies: article_reviews (moderated)
CREATE POLICY "Users read own or admins read article reviews"
  ON public.article_reviews FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users submit review on published article"
  ON public.article_reviews FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND moderated_by IS NULL
    AND status IN ('pending', 'approved')
    AND (SELECT public.is_published_article(article_id))
  );

CREATE POLICY "Owners edit own review or admins moderate"
  ON public.article_reviews FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
  WITH CHECK (
    (SELECT public.is_admin())
    OR (user_id = (SELECT auth.uid()) AND moderated_by IS NULL)
  );

CREATE POLICY "Owners delete own review or admins"
  ON public.article_reviews FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Policies: article_comments
CREATE POLICY "Users read own or admins read article comments"
  ON public.article_comments FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Users insert comment on published article"
  ON public.article_comments FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND moderated_by IS NULL
    AND is_deleted = FALSE
    AND status IN ('pending', 'approved')
    AND (SELECT public.is_published_article(article_id))
  );

CREATE POLICY "Owners update own comment or admins moderate"
  ON public.article_comments FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
  WITH CHECK (
    (SELECT public.is_admin())
    OR (user_id = (SELECT auth.uid()) AND moderated_by IS NULL)
  );

CREATE POLICY "Owners delete own comment or admins"
  ON public.article_comments FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Policies: article_comment_reports
CREATE POLICY "Users create comment reports"
  ON public.article_comment_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_user_id = (SELECT auth.uid()) AND status = 'open' AND reviewed_by IS NULL);

CREATE POLICY "Users read own reports or admins read all"
  ON public.article_comment_reports FOR SELECT TO authenticated
  USING (reporter_user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- -----------------------------------------------------------------------------
-- 7. STORAGE BUCKET FOR ARTICLE MEDIA (article-media)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'article-media',
  'article-media',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read article-media" ON storage.objects;
CREATE POLICY "Public read article-media"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'article-media');

DROP POLICY IF EXISTS "Authorized authors upload article-media" ON storage.objects;
CREATE POLICY "Authorized authors upload article-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'article-media'
    AND (SELECT public.can_author_articles())
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

DROP POLICY IF EXISTS "Editorial staff manage article-media" ON storage.objects;
CREATE POLICY "Editorial staff manage article-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'article-media'
    AND (
      (SELECT public.is_editorial_staff())
      OR (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    )
  );

-- -----------------------------------------------------------------------------
-- 8. DEFAULT ARTICLE MODULE CONFIGURATION & SEED TAXONOMY
-- -----------------------------------------------------------------------------
INSERT INTO public.admin_settings (setting_key, setting_value, description, is_public)
VALUES (
  'article_module_config',
  '{
    "allow_approved_authors": true,
    "comment_moderation_mode": "immediate",
    "review_moderation_mode": "immediate"
  }'::jsonb,
  'Controls external approved article authors and comment/review moderation mode (immediate vs pre_moderated)',
  TRUE
)
ON CONFLICT (setting_key) DO NOTHING;

INSERT INTO public.article_categories (slug, name, description, sort_order, is_active)
VALUES
  ('leadership-insights', 'Leadership & Profiles', 'Deep dives into founders, policymakers, researchers, and domain pioneers across India.', 1, TRUE),
  ('business-economy', 'Business & Economy', 'Case studies, MSME growth stories, industrial trends, and market analyses.', 2, TRUE),
  ('brands-innovation', 'Brands & Innovation', 'How homegrown Indian consumer and B2B brands build trust, craft, and scale.', 3, TRUE),
  ('organisations-policy', 'Organisations & Policy', 'Civic initiatives, chambers of commerce, NGOs, and governance research.', 4, TRUE),
  ('institutions-education', 'Institutions & Research', 'Universities, think tanks, healthcare centres, and academic breakthroughs.', 5, TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.article_tags (slug, name)
VALUES
  ('india-growth', 'India Growth'),
  ('fintech', 'FinTech'),
  ('manufacturing', 'Manufacturing'),
  ('sustainability', 'Sustainability'),
  ('governance', 'Governance'),
  ('higher-education', 'Higher Education'),
  ('d2c-brands', 'D2C Brands'),
  ('public-policy', 'Public Policy')
ON CONFLICT (slug) DO NOTHING;
