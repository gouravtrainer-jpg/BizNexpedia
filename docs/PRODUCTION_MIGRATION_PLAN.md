# BizNexpedia — Production Migration & Rollout Plan

**Target Production Project:** `kgqkvetdhtvlkvktdind`  
**Prerequisite Gate:** Complete every item in [STAGING_DEPLOYMENT_GUIDE.md](./STAGING_DEPLOYMENT_GUIDE.md) cleanly on staging before touching production.

---

## 1. Pre-Migration Production Checks & Backup Readiness

1. **Do not** apply any schema change during peak traffic without a fresh backup:
   - Open **Supabase Dashboard (`kgqkvetdhtvlkvktdind`) → Project Settings → Database → Backups**.
   - Verify automated backup / PITR status; take an on-demand snapshot/logical `pg_dump` backup (`--schema=public`) before running migrations.
2. Inspect current applied migration history on production (read-only):
   ```sql
   SELECT version, name
   FROM supabase_migrations.schema_migrations
   ORDER BY version;
   ```
   Confirm whether `202612180001_articles_module.sql` is already applied alongside `202612170001`, `202612170002`, and `202612170003`.
3. Inspect existing rows in `public.payment_webhook_events` and `public.verification_documents` (read-only) before applying `202612190001_staging_security_remediation.sql`:
   ```sql
   SELECT count(*) AS webhook_count,
          count(*) FILTER (WHERE processed_at IS NULL AND processing_error IS NOT NULL) AS failed_webhooks
   FROM public.payment_webhook_events;
   ```

---

## 2. Production Database Migration Order (Forward-Only)

Never modify previously applied migrations (`202612170001`–`202612170003`). Apply forward-only migrations in order:

1. *(If not yet applied to production)* `supabase/migrations/202612180001_articles_module.sql`
2. `supabase/migrations/202612190001_staging_security_remediation.sql`

### Key Production Behavior During `202612190001_staging_security_remediation.sql`

- **`verification_documents` policy replacement:** Drops `"Users insert own verification docs"` and immediately recreates it inside the same migration transaction using `vr.profile_id = public.verification_documents.profile_id` and active profile ownership checks.
- **`payment_webhook_events` column backfill:** Adds `processing_status`, `attempt_count`, and `last_attempted_at` with safe defaults, then backfills existing rows (`processed_at IS NOT NULL -> 'processed'`, `processing_error IS NOT NULL -> 'failed'`).
- **Transactional RPCs & Rate Limiter Table:** Creates `claim_razorpay_webhook_event`, `process_razorpay_payment_captured`, `process_razorpay_payment_failed`, `process_razorpay_payment_refunded`, `rate_limit_buckets`, and `consume_rate_limit`, all locked down to `service_role` only (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`).

---

## 3. Code & Database Cutover Sequence

Because the new application code in `src/app/api/webhooks/razorpay/route.ts` and `src/lib/razorpay/webhook-processor.ts` calls `claim_razorpay_webhook_event` and `process_razorpay_payment_*`, deploy in this exact order:

1. **Apply DB Migration First:** Execute `202612190001_staging_security_remediation.sql` (and `202612180001` if missing) on `kgqkvetdhtvlkvktdind`. Note: `rate_limit_buckets` and new columns/RPCs are strictly additive and backwards-compatible with existing queries while old code drains.
2. **Verify DB Objects Read-Only:**
   ```sql
   -- 1. Confirm F-03 policy qualification
   SELECT policyname, with_check
   FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'verification_documents'
     AND policyname = 'Users insert own verification docs';

   -- 2. Confirm new functions have empty search_path and service_role-only EXECUTE
   SELECT p.proname, p.prosecdef, p.proconfig,
          has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
          has_function_privilege('service_role', p.oid, 'EXECUTE') AS sr_exec
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN (
       'claim_razorpay_webhook_event',
       'process_razorpay_payment_captured',
       'process_razorpay_payment_failed',
       'process_razorpay_payment_refunded',
       'consume_rate_limit'
     );

   -- 3. Confirm rate_limit_buckets has RLS enabled & zero anon/auth grants
   SELECT rowsecurity
   FROM pg_tables
   WHERE schemaname = 'public' AND tablename = 'rate_limit_buckets';
   ```
3. **Configure Optional Upstash Redis Env Vars in Vercel Production** *(recommended for sub-5ms rate limiting)*:
   - Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in Vercel Production if using Upstash; otherwise PostgreSQL `consume_rate_limit` handles distributed rate limiting automatically with zero additional services.
4. **Deploy Application Code to Vercel Production:** Promote the validated release build cleanly.

---

## 4. Rollback & Contingency Plan

If an issue is detected immediately after application rollout:

1. **Application Rollback:** Instantly roll back to the previous Vercel Production deployment in **Vercel → Deployments → Instant Rollback**.
2. **Database Recovery:**
   - Because `202612190001_staging_security_remediation.sql` only adds columns (`processing_status`, `attempt_count`, `last_attempted_at`), an additive table (`rate_limit_buckets`), and new `service_role` RPCs while fixing the `verification_documents` `INSERT` policy bug, old application code can run alongside the new schema cleanly except `webhooks/razorpay` (which didn't pass `processing_status` directly, relying on the column default `'processing'`).
   - Do **not** revert `Users insert own verification docs` back to the buggy tautology.
   - If a full schema restore were ever required, restore from the pre-migration snapshot taken in Step 1.

---

## 5. Post-Deployment Smoke Checks

1. Verify `/admin/audit-logs`, `/admin/payments`, `/admin/verification`, and `/admin/roles` reject `editor` sessions cleanly.
2. Check `/admin/payments` Webhook Reconciliation panel for any historical `failed` webhook events that may need one-click retry.
3. Verify login rate limiting (`429`) and Razorpay live webhook delivery (`200`).
4. Run **Supabase Dashboard → Advisors** and confirm zero critical security alerts.
