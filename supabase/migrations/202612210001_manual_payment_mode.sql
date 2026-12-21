-- =============================================================================
-- BizNexpedia Manual Payment Mode Hardening (Forward-Only Migration)
-- File: supabase/migrations/202612210001_manual_payment_mode.sql
--
-- Adds optional payment_date tracking on subscription_requests and enforces
-- duplicate transaction reference / UTR prevention for open & approved requests.
-- Non-destructive: preserves all existing rows cleanly.
-- =============================================================================

ALTER TABLE public.subscription_requests
  ADD COLUMN IF NOT EXISTS payment_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_requests_unique_txn_ref
  ON public.subscription_requests (lower(pg_catalog.btrim(transaction_reference)))
  WHERE pg_catalog.btrim(transaction_reference) <> ''
    AND status IN ('pending', 'under_review', 'approved');
