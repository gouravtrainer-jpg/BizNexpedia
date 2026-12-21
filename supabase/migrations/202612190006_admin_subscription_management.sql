-- =============================================================================
-- BizNexpedia Admin Subscription & Request Management (Forward-Only Migration)
-- File: supabase/migrations/202612190006_admin_subscription_management.sql
--
-- Extends subscription_requests and article_subscriptions for:
--   - Request status 'under_review', offline payment metadata & private proof path
--   - Manual activation / revocation audit metadata columns
--   - Private Storage upload policy for `${auth.uid()}/payment-proof/*` inside
--     existing `verification-documents` bucket (owner + admins read-only).
-- Preserves all existing records and earlier migrations cleanly.
-- =============================================================================

-- 1. Extend subscription_requests
ALTER TABLE public.subscription_requests
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS transaction_reference TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_amount_paise BIGINT,
  ADD COLUMN IF NOT EXISTS proof_storage_path TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subscription_requests_status_check'
  ) THEN
    ALTER TABLE public.subscription_requests
      DROP CONSTRAINT subscription_requests_status_check;
  END IF;
  ALTER TABLE public.subscription_requests
    ADD CONSTRAINT subscription_requests_status_check
    CHECK (status IN ('pending', 'under_review', 'approved', 'rejected'));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

-- 2. Extend article_subscriptions for offline verification & revocation tracking
ALTER TABLE public.article_subscriptions
  ADD COLUMN IF NOT EXISTS offline_payment_amount_paise BIGINT,
  ADD COLUMN IF NOT EXISTS offline_payment_reference TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS offline_payment_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_reason TEXT NOT NULL DEFAULT '';

-- 3. Extend private `verification-documents` bucket upload policy cleanly
--    for `${auth.uid()}/payment-proof/*`
DROP POLICY IF EXISTS "Users upload own verification-documents" ON storage.objects;
CREATE POLICY "Users upload own verification-documents"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'verification-documents'
    AND pg_catalog.strpos(name, '..') = 0
    AND name NOT LIKE '/%'
    AND (
      (
        pg_catalog.array_length(storage.foldername(name), 1) = 2
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[2] = 'payment-proof'
      )
      OR (
        pg_catalog.array_length(storage.foldername(name), 1) >= 3
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
        AND (storage.foldername(name))[3] = 'verification'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::TEXT = (storage.foldername(name))[2]
            AND p.owner_user_id = (SELECT auth.uid())
            AND p.deleted_at IS NULL
        )
      )
    )
  );

-- 4. Allow image/webp alongside PDF/JPEG/PNG in verification-documents for UPI/bank proof screenshots
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'verification-documents';
