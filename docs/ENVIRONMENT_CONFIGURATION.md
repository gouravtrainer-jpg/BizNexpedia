# BizNexpedia — Hostinger & Supabase Environment Configuration

> [!CAUTION]
> Never commit `.env`, `.env.local`, `.env.production`, or real secret values to GitHub. Configure production values exclusively in the **Hostinger Managed Node.js Environment Variables** dashboard.

---

## 1. Required Environment Variables

| Variable | Visibility | Used In | Purpose / Expected Value |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Public (Browser + Server) | Auth callbacks, OAuth redirects, SEO `sitemap.xml` / `robots.txt`, sharing links | Canonical HTTPS URL: `https://biznexpedia.com` |
| `NEXT_PUBLIC_APP_NAME` | Public | Metadata & branding | `BizNexpedia` |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase SSR & browser clients | `https://kgqkvetdhtvlkvktdind.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase SSR & browser clients | Supabase project `anon` / publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only Secret** | `src/lib/supabase/admin.ts` (webhooks, cron, admin actions, analytics, rate limit RPC, verification signed URLs) | Supabase `service_role` key (NEVER prefix with `NEXT_PUBLIC_`) |
| `PAYMENT_MODE` | Server-Only | `src/lib/razorpay/client.ts`, billing routes | `manual` or `razorpay` |
| `CRON_SECRET` | **Server-Only Secret** | `GET/POST /api/cron/subscriptions` | Random secret `>= 16` chars (recommended 32+ chars) |

---

## 2. Conditional & Optional Variables

### Razorpay (Required only when `PAYMENT_MODE=razorpay`)
> [!NOTE]
> The codebase reads `NEXT_PUBLIC_RAZORPAY_KEY_ID` (both client checkout and server `Razorpay` SDK in `src/lib/razorpay/client.ts`), **not** `RAZORPAY_KEY_ID`.

| Variable | Visibility | Purpose |
|---|---|---|
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public | Razorpay Key ID (`rzp_test_*` or `rzp_live_*`) — used by both client checkout and server `getRazorpayInstance()` |
| `RAZORPAY_KEY_SECRET` | **Server-Only Secret** | Razorpay order creation & checkout HMAC verification |
| `RAZORPAY_WEBHOOK_SECRET` | **Server-Only Secret** | `POST /api/webhooks/razorpay` signature verification |

### Transactional Email & Support (Optional — Resend)
| Variable | Visibility | Purpose |
|---|---|---|
| `RESEND_API_KEY` | **Server-Only Secret** | Enables `/api/articles/newsletter`, `/api/contact` email relay, and notification emails |
| `EMAIL_FROM` | Server-Only | Verified sender address, e.g. `noreply@biznexpedia.com` |
| `SUPPORT_EMAIL` | Server-Only | Support inbox fallback (defaults to `hello@biznexpedia.com`) |

### Distributed Rate Limiting Override (Optional — Upstash Redis)
| Variable | Visibility | Purpose |
|---|---|---|
| `UPSTASH_REDIS_REST_URL` | **Server-Only** | Optional Redis REST URL; when unset, automatically uses PostgreSQL `consume_rate_limit` RPC |
| `UPSTASH_REDIS_REST_TOKEN` | **Server-Only Secret** | Upstash REST Bearer token |

### Public Social Links (Optional — Footer)
| Variable | Visibility | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SOCIAL_LINKEDIN_URL` | Public | Official LinkedIn URL in footer (optional) |
| `NEXT_PUBLIC_SOCIAL_YOUTUBE_URL` | Public | Official YouTube URL in footer (optional) |
| `NEXT_PUBLIC_SOCIAL_WEBSITE_URL` | Public | Official Website URL in footer (optional) |

---

## 3. External Service & Backup Settings Checklist (Manual Configuration)
1. **Supabase Auth (`kgqkvetdhtvlkvktdind`):**
   - **Site URL:** `https://biznexpedia.com`
   - **Redirect URLs:** `https://biznexpedia.com/auth/callback` (and `http://localhost:3000/auth/callback` for local dev only if needed)
   - **Google Provider:** Enabled with matching Client ID / Secret and authorized redirect URI `https://kgqkvetdhtvlkvktdind.supabase.co/auth/v1/callback`
   - **Password Security:** Enable Leaked Password Protection (HaveIBeenPwned — currently flagged `WARN` by Supabase Security Advisors) and minimum 8+ character strong password policy
2. **Database Backups (`kgqkvetdhtvlkvktdind` Free Plan):**
   - Note that `.env.local` contains only REST/Auth keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and **not** `DATABASE_URL` or `SUPABASE_DB_PASSWORD`. Use the Supabase Dashboard → **Connect** PostgreSQL URI on a machine with `pg_dump` to create & verify backups prior to schema migrations (`202612270001_individual_profile_enhancement.sql`).
3. **Hostinger Scheduler / Cron:**
   - Schedule daily `GET` or `POST` to `https://biznexpedia.com/api/cron/subscriptions` with header `Authorization: Bearer <CRON_SECRET>`.
