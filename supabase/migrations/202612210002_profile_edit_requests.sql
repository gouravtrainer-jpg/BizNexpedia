-- =============================================================================
-- BizNexpedia Admin-Authorized Profile Editing & Reapproval Workflow
-- File: supabase/migrations/202612210002_profile_edit_requests.sql
--
-- Adds public.profile_edit_requests to support:
--   - Contributor requests to edit already-approved/published profiles
--   - Admin/Super Admin authorization & rejection with mandatory reason
--   - Staged working snapshot (staged_snapshot_json) so live published
--     profiles remain completely unchanged and visible during editing/reapproval
--   - Partial unique index preventing duplicate active edit requests per profile
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.profile_edit_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  contributor_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  request_reason TEXT NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(request_reason)) >= 5),
  requested_changes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN (
      'pending',
      'approved',
      'rejected',
      'submitted',
      'under_review',
      'changes_requested',
      'reapproved',
      'reapproval_rejected'
    )
  ),
  previous_approval_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT NOT NULL DEFAULT '',
  approved_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  reapproved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reapproved_at TIMESTAMPTZ,
  revision_id UUID REFERENCES public.profile_revisions(id) ON DELETE SET NULL,
  staged_snapshot_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce one active edit request cycle per profile
CREATE UNIQUE INDEX IF NOT EXISTS idx_profile_edit_requests_one_active_per_profile
  ON public.profile_edit_requests (profile_id)
  WHERE status IN ('pending', 'approved', 'submitted', 'under_review', 'changes_requested');

CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_contributor
  ON public.profile_edit_requests (contributor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_status
  ON public.profile_edit_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_profile
  ON public.profile_edit_requests (profile_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_profile_edit_requests_updated_at ON public.profile_edit_requests;
CREATE TRIGGER trg_profile_edit_requests_updated_at
  BEFORE UPDATE ON public.profile_edit_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profile_edit_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.profile_edit_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.profile_edit_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_edit_requests TO service_role;

DROP POLICY IF EXISTS "Contributors read own profile edit requests" ON public.profile_edit_requests;
CREATE POLICY "Contributors read own profile edit requests"
  ON public.profile_edit_requests FOR SELECT
  TO authenticated
  USING (contributor_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Editorial staff read all profile edit requests" ON public.profile_edit_requests;
CREATE POLICY "Editorial staff read all profile edit requests"
  ON public.profile_edit_requests FOR SELECT
  TO authenticated
  USING (public.is_editorial_staff());

DROP POLICY IF EXISTS "Contributors create own edit requests for approved profiles" ON public.profile_edit_requests;
CREATE POLICY "Contributors create own edit requests for approved profiles"
  ON public.profile_edit_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    contributor_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND approved_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = profile_id
        AND p.owner_user_id = (SELECT auth.uid())
        AND p.editorial_status = 'approved'::public.editorial_status_type
        AND p.deleted_at IS NULL
    )
  );
