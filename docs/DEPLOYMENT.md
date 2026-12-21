# BizNexpedia — Production Deployment & Operations Guide

**Target Platform:** Vercel + Supabase (`kgqkvetdhtvlkvktdind`) + Razorpay  
**Primary Region:** India (`Asia/Kolkata` display, UTC storage, INR currency)

---

## 1. Environment Variables Checklist

Copy `.env.example` to `.env.local` locally, and configure all values in **Vercel Project Settings → Environment Variables**:

| Variable | Visibility | Description |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Public (**Required**) | Production canonical URL (e.g., `https://biznexpedia.in`) |
| `NEXT_PUBLIC_APP_NAME` | Public (**Required**) | `BizNexpedia` |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (**Required**) | Supabase Project URL (`https://kgqkvetdhtvlkvktdind.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (**Required**) | Supabase `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret (Required, Server Only)** | Supabase `service_role` key (NEVER prefix with `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public (**Required for Paid Categories**) | Razorpay Key ID (`rzp_live_...` or `rzp_test_...`) |
| `RAZORPAY_KEY_SECRET` | **Secret (Required for Paid Categories)** | Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | **Secret (Required for Webhooks)** | Razorpay Webhook Signing Secret |
| `CRON_SECRET` | **Secret (Required for Cron)** | Random 32+ char bearer token used by Vercel Cron |
| `RESEND_API_KEY` | **Secret (Optional)** | Optional transactional email API key |
| `EMAIL_FROM` | Optional | Verified sender email (e.g., `noreply@biznexpedia.in`) |

---

## 2. Supabase Production Setup & Migration Order

1. Verify project region (**ap-south-1 (Mumbai)**) and automated backup / PITR status in **Supabase Dashboard → Project Settings → Database → Backups**.
2. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://biznexpedia.in`.
   - Add Redirect URLs: `https://biznexpedia.in/auth/callback` and `https://biznexpedia.in/auth/reset-password`.
   - Enable **Confirm email** under **Authentication → Providers → Email**.
3. Apply database migrations in strict dependency order:
   1. `supabase/migrations/202612170001_initial_schema.sql`
   2. `supabase/migrations/202612170002_rls_and_storage.sql`
   3. `supabase/migrations/202612170003_postgres_optimizations.sql`
   *(Note: If applied via Supabase MCP `apply_migration`, server-generated version timestamps are recorded in `supabase_migrations.schema_migrations`; use `supabase migration repair` if adopting Supabase CLI `db push` later.)*
4. Execute `supabase/seed.sql` (idempotent categories, dynamic `category_fields`, and `admin_settings`).
5. Bootstrap your first **Super Administrator** after registering via `/auth/register`:
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   SELECT id, 'super_admin' FROM public.user_profiles WHERE email = '<founder-email>'
   ON CONFLICT (user_id, role) DO NOTHING;
   ```
6. Review **Supabase Dashboard → Advisors (Security & Performance)** immediately after migration.

---

## 3. Post-Migration Read-Only Verification SQL (Prepared Only)

Run the prepared strictly read-only verification script `docs/POST_MIGRATION_SECURITY_VERIFICATION.sql` immediately after applying migrations and `seed.sql` to verify table/column privileges, function ACLs, `pg_default_acl`, RLS enablement, absence of non-invoker views, Storage buckets/policies, `SECURITY DEFINER` `search_path = ''`, `audit_logs` immutability trigger, and seeded counts.

```sql
-- Quick summary sanity check (full 10-part script in docs/POST_MIGRATION_SECURITY_VERIFICATION.sql):
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = TRUE) AS rls_enabled_tables,
  (SELECT count(*) FROM information_schema.views WHERE table_schema = 'public') AS public_views_count,
  (SELECT count(*) FROM public.categories) AS categories_count,
  (SELECT count(*) FROM public.category_fields) AS fields_count,
  (SELECT count(*) FROM public.admin_settings) AS settings_count;
```

---

## 4. Storage Buckets & Policies Verification

Migration `202612170002_rls_and_storage.sql` creates:
- **`profile-media`** (`public = true`, 5 MB limit, `image/jpeg`, `image/png`, `image/webp`):
  - Public `SELECT` allowed; authenticated owners may upload/update/delete strictly inside `<auth.uid()>/<editable_profile_id>/<purpose>/` only while the profile is `draft` or `changes_requested`.
- **`verification-documents`** (`public = false`, 10 MB limit, `application/pdf`, `image/jpeg`, `image/png`):
  - Private bucket; owners can upload under `<auth.uid()>/<owned_profile_id>/verification/` and cannot overwrite objects already registered in `public.verification_documents`. Admins retrieve 120-second signed URLs via `/api/admin/verification/document-url`.

Verify in **Supabase Dashboard → Storage** that `verification-documents` shows **Private** (Public toggle OFF).

---

## 5. Razorpay & Webhook Setup

1. In **Razorpay Dashboard → Settings → API Keys**, generate keys and set `NEXT_PUBLIC_RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. In **Razorpay Dashboard → Webhooks**, add webhook URL:
   - `https://biznexpedia.in/api/webhooks/razorpay`
   - Subscribe to events: `payment.captured`, `payment.failed`, `refund.processed`.
   - Copy the Webhook Secret into `RAZORPAY_WEBHOOK_SECRET`.
3. Verify in Razorpay **Test Mode** first before switching to Live keys.

---

## 6. Scheduled Subscription Expiry Automation

`vercel.json` configures a daily Vercel Cron job at `02:00 UTC` (`07:30 IST`):
- Endpoint: `/api/cron/subscriptions`
- Authentication: Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured in Vercel Environment Variables.

---

## 7. Domain, DNS & Vercel Production Deployment

1. Connect the GitHub repository to **Vercel**.
2. Set Framework Preset: **Next.js**, Build Command: `npm run build`.
3. Add custom domain `biznexpedia.in` and `www.biznexpedia.in` in Vercel Domains and configure DNS records.
4. Confirm `/sitemap.xml`, `/robots.txt`, security headers (`X-Frame-Options`, `Content-Security-Policy`, `HSTS`), and public discovery pages load cleanly.

---

## 8. Rollback, Monitoring & Smoke-Test Checklist

- **Rollback & Recovery Strategy:** Migrations follow a forward-only model. If a migration fails midway, PostgreSQL rolls back that migration's transaction automatically; for post-deployment issues, apply a forward corrective SQL migration or restore from the pre-migration Supabase backup/PITR checkpoint and revert the Vercel deployment.
- **Monitoring & Incident Response:**
  - Review **Supabase Security Advisor** and **Supabase Performance Advisor** after every schema migration.
  - Monitor `public.audit_logs`, `public.payment_webhook_events` (`processing_error IS NOT NULL`), Vercel runtime logs, and `/api/cron/subscriptions` results daily.
  - On suspected credential exposure (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`), rotate the affected secret immediately in Supabase/Razorpay/Vercel and audit recent `audit_logs` & `payment_webhook_events`.
- **Post-Deployment Smoke Tests:**
  1. Visit `/`, `/explore`, `/categories/business`, `/profiles/<slug>`, `/sitemap.xml`, and `/robots.txt` as anonymous visitor.
  2. Verify `/rest/v1/profiles` returns permission denied for `anon`, and signed-in `authenticated` contributors see only their own profiles.
  3. Register a contributor account, verify email callback, create draft, upload media, call `submit_profile` (verify single revision + submission created; duplicate submit returns `409`).
  4. Verify editorial review (`start_review` → `request_changes` → resubmit → `approve` → `publish`), independent verification upload + admin signed URL, Razorpay test checkout + duplicate webhook idempotency, and `audit_logs` immutability.
