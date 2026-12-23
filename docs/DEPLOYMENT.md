# BizNexpedia — Hostinger Production Deployment & Operations Guide

**Target Hosting:** Hostinger Managed Node.js Web App  
**Production Domain:** `https://biznexpedia.com`  
**Database & Auth:** Supabase (`kgqkvetdhtvlkvktdind`)  
**Payments:** Manual UPI/Bank mode (`PAYMENT_MODE=manual`) at launch; Razorpay (`PAYMENT_MODE=razorpay`) after domain activation  

---

## 1. Hostinger Build & Runtime Configuration

- **Node.js Version:** Node.js `22` LTS (`>=22.0.0` in `package.json`)
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Start Command:** `npm run start` (`next start` honors Hostinger's `PORT` environment variable automatically)

---

## 2. Production Environment Variables Checklist

Copy `.env.example` for local setup, and enter actual secrets directly in **Hostinger hPanel → Node.js / Environment Variables** (never commit `.env.local` or secrets to GitHub):

| Variable | Required at Launch | Notes |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | **Yes** | `https://biznexpedia.com` |
| `NEXT_PUBLIC_APP_NAME` | **Yes** | `BizNexpedia` |
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | `https://kgqkvetdhtvlkvktdind.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Supabase `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes (Server Only)** | Supabase secret / `service_role` key |
| `PAYMENT_MODE` | **Yes** | Set `manual` initially; switch to `razorpay` after Razorpay KYC & Test Mode verification |
| `CRON_SECRET` | **Yes** | Random 32+ character bearer secret for `/api/cron/subscriptions` |
| `SUPPORT_EMAIL` | **Recommended** | `hello@biznexpedia.com` |
| `EMAIL_FROM` | Optional (for Resend) | Verified sender, e.g. `noreply@biznexpedia.com` |
| `RESEND_API_KEY` | Optional | Enables transactional emails and `/api/articles/newsletter` |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | After Razorpay Setup | `rzp_test_...` for staging verification, then `rzp_live_...` |
| `RAZORPAY_KEY_SECRET` | After Razorpay Setup | Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | After Razorpay Setup | Webhook signing secret from Razorpay Dashboard |

---

## 3. Supabase Production URLs & Storage Verification

1. **Authentication → URL Configuration**:
   - **Site URL:** `https://biznexpedia.com`
   - **Redirect URLs:** `https://biznexpedia.com/auth/callback` and `https://biznexpedia.com/auth/reset-password`
2. **Migrations:** All 12 migrations (`202612170001` through `202612210002`) are already applied on `kgqkvetdhtvlkvktdind`.
3. **Storage Buckets:** Verify `profile-media` (public), `article-media` (public), and `verification-documents` (private) remain intact.

---

## 4. Scheduled Subscription & Article Cron Job (Hostinger)

Configure a daily Hostinger Cron Job (e.g. `02:00 UTC` / `07:30 IST`):

```bash
curl -fsS -X GET "https://biznexpedia.com/api/cron/subscriptions" \
  -H "Authorization: Bearer <YOUR_CRON_SECRET>"
```

Both `GET` and `POST` are supported and require timing-safe bearer validation against `CRON_SECRET`.

---

## 5. Razorpay Production Activation (After Live HTTPS Domain Is Active)

1. Verify SSL (`https://biznexpedia.com`) and `/api/health` (`200 OK`).
2. Add `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Hostinger.
3. Configure Razorpay Dashboard webhook URL:
   - `https://biznexpedia.com/api/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed`, `refund.processed`
4. Validate in Razorpay Test Mode first, set `PAYMENT_MODE=razorpay`, verify a checkout + webhook round-trip, then switch to Live keys.
