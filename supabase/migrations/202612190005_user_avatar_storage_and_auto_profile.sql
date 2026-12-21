-- =============================================================================
-- BizNexpedia User Account Avatar Storage & Auto-Profile RLS (Forward-Only)
-- File: supabase/migrations/202612190005_user_avatar_storage_and_auto_profile.sql
--
-- Extends existing `profile-media` Storage policies so authenticated users can
-- upload, replace, and remove their OWN account avatar strictly under:
--   ${auth.uid()}/account-avatar/<filename>
-- while preserving all existing profile media ownership and editorial guards.
-- Also allows authenticated users to insert their own base user_profiles row
-- once (`id = auth.uid()`) for idempotent auto-profile initialization.
-- =============================================================================

-- 1. Idempotent self-insert policy on user_profiles (only own auth.uid())
DROP POLICY IF EXISTS "Users insert own profile row" ON public.user_profiles;
CREATE POLICY "Users insert own profile row"
  ON public.user_profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

GRANT INSERT ON TABLE public.user_profiles TO authenticated;

-- 2. Extend profile-media Storage policies to include `${auth.uid()}/account-avatar/*`
DROP POLICY IF EXISTS "Users upload own profile-media" ON storage.objects;
CREATE POLICY "Users upload own profile-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) = 2
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[2] = 'account-avatar'
      )
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users update own profile-media" ON storage.objects;
CREATE POLICY "Users update own profile-media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) = 2
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[2] = 'account-avatar'
      )
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.profile_media pm
          JOIN public.profiles p2 ON p2.id = pm.profile_id
          WHERE pm.storage_bucket = 'profile-media'
            AND pm.storage_path = name
            AND (
              p2.editorial_status NOT IN ('draft', 'changes_requested')
              OR p2.publication_status <> 'unpublished'
              OR p2.deleted_at IS NOT NULL
            )
        )
      )
    )
  )
  WITH CHECK (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) = 2
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[2] = 'account-avatar'
      )
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] IN ('logo', 'cover', 'gallery')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users delete own profile-media" ON storage.objects;
CREATE POLICY "Users delete own profile-media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'profile-media'
    AND (
      (SELECT public.is_admin())
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) = 2
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[2] = 'account-avatar'
      )
      OR (
        pg_catalog.strpos(name, '..') = 0
        AND name NOT LIKE '/%'
        AND pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.editorial_status IN ('draft', 'changes_requested')
            AND p.publication_status = 'unpublished'
            AND p.deleted_at IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.profile_media pm
          JOIN public.profiles p2 ON p2.id = pm.profile_id
          WHERE pm.storage_bucket = 'profile-media'
            AND pm.storage_path = name
            AND (
              p2.editorial_status NOT IN ('draft', 'changes_requested')
              OR p2.publication_status <> 'unpublished'
              OR p2.deleted_at IS NOT NULL
            )
        )
      )
    )
  );
