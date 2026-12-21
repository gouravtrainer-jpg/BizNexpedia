# BizNexpedia

> **Knowledge. Discovery. Professional Identity.**  
> An India-first professional knowledge encyclopedia, directory, and editorial publishing platform built with Next.js 15, React 19, TypeScript, Tailwind CSS, and Supabase.

---

## Overview

BizNexpedia combines two integrated platforms:

1. **Five-Pillar Knowledge Directory:**
   - **Individuals**, **Businesses**, **Brands**, **Organisations**, and **Institutions**
   - Unique permanent `BNP-*` IDs, structured category-specific metadata, independent verification documents, and editorial approval before publication
   - Admin-authorized **Profile Edit Request & Reapproval Workflow** (`public.profile_edit_requests`) with staged snapshots so live published profiles remain unchanged and publicly safe until approved

2. **Articles & Knowledge Publishing Module:**
   - Public SEO-friendly article reading, category/tag discovery, search, ratings, reviews, and nested comments
   - Role-gated authoring & editorial desk workflow (`Draft → Submitted → Under Review → Approved → Published / Scheduled`)
   - Multi-image uploads, storage quota enforcement, revisions, and reader analytics

3. **Subscriptions & Flexible Payment Modes:**
   - Two clear annual INR plans: **Individual Premium (`₹299/year`)** and **Business Premium (`₹499/year`)** (`365`-day validity, configurable in Admin Settings)
   - **`PAYMENT_MODE=manual`**: Launches immediately with admin-configurable offline UPI / bank instructions, transaction/UTR validation, private payment-proof storage, duplicate-UTR protection, and administrator approval
   - **`PAYMENT_MODE=razorpay`**: Full Razorpay Checkout, server-side HMAC signature verification, webhook idempotency (`payment_webhook_events`), and manual approval fallback

---

## Tech Stack

- **Framework:** Next.js 15 App Router (`next start` SSR + Route Handlers)
- **Language & UI:** React 19, TypeScript `5.8`, Tailwind CSS `3`, Radix UI, Lucide Icons, Recharts
- **Validation:** React Hook Form + Zod
- **Database, Auth & Storage:** Supabase PostgreSQL (RLS + triggers + RPCs), Supabase Auth (`@supabase/ssr`), Supabase Storage (`profile-media`, `verification-documents`, `article-media`)
- **Payments & Email:** Razorpay SDK (`^2.9.6`), Resend API (optional)
- **Testing & Quality:** Vitest (`vitest run`), ESLint (`next lint`), TypeScript (`tsc --noEmit`)

---

## Project Structure

```text
src/
├── app/
│   ├── (public)/        # Directory, categories, profiles, articles, pricing, contact
│   ├── (contributor)/   # /dashboard: profiles, edit requests, articles, verification, billing
│   ├── (admin)/         # /admin: overview, users, profiles & edit requests, articles, payments, settings, roles, audit logs
│   ├── api/             # Server API routes (/api/health, auth, profiles, edit-requests, articles, payments, webhooks, cron)
│   └── auth/            # Login, register, password reset, auth callback
├── components/          # UI primitives, public views, contributor & admin consoles
├── lib/                 # Supabase clients, RBAC, workflows, entitlements, Razorpay, rate limiting, audit
└── types/               # TypeScript domain & database definitions
supabase/
├── migrations/          # Ordered forward-only PostgreSQL migrations
└── seed.sql             # Base directory & category seed data
tests/                   # Automated Vitest security & workflow suites
```

---

## Local Development

### Prerequisites

- **Node.js `22` LTS** (`>=22.0.0`)
- **npm**
- A **Supabase** project with all SQL files in `supabase/migrations/` applied

### Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example`:

   ```bash
   cp .env.example .env.local
   ```

   Fill in your Supabase project URL, anon key, server-only `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, and set `PAYMENT_MODE=manual` (or `razorpay` when Razorpay keys are ready).  
   **Never commit `.env.local` or any secrets to Git.**

3. Run quality checks and start locally:

   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   npm run start
   ```

4. Health check endpoint:

   ```text
   GET /api/health
   ```

---

## Environment Variables Reference

See [.env.example](.env.example) for the full template:

- **Required for Startup & Auth:**
  - `NEXT_PUBLIC_APP_URL` (e.g., `https://biznexpedia.com`)
  - `NEXT_PUBLIC_APP_NAME` (`BizNexpedia`)
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` *(server-only)*
- **Billing Mode (`manual` or `razorpay`):**
  - `PAYMENT_MODE=manual` *(recommended until Razorpay keys are active)*
  - `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` *(required only when `PAYMENT_MODE=razorpay`)*
- **Scheduled Tasks (Cron):**
  - `CRON_SECRET` *(32+ char bearer secret for `/api/cron/subscriptions`)*
- **Optional Integrations:**
  - `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL` *(in-app notifications still operate if Resend is unset)*
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` *(falls back to PostgreSQL `consume_rate_limit` RPC when unset)*

---

## Deploying to Hostinger (Managed Node.js 22 Hosting)

BizNexpedia uses Next.js SSR, authentication middleware, and API routes (it is **not** a static HTML export).

1. **GitHub:** Push clean source to your private repository (`main` branch). Verify `.env.local` and `.next/` are excluded by `.gitignore`.
2. **Hostinger Node.js App Settings:**
   - Framework Preset: **Next.js**
   - Node.js Version: **22 LTS**
   - Build Command: `npm run build`
   - Start Command: `npm run start`
   - Add all required environment variables in Hostinger's environment settings.
3. **Supabase Auth Redirect URLs:**
   In **Supabase Dashboard → Authentication → URL Configuration**, set:
   - **Site URL:** `https://biznexpedia.com`
   - **Redirect URLs:**
     - `https://biznexpedia.com/auth/callback`
     - `https://biznexpedia.com/auth/reset-password`
4. **Daily Scheduled Cron Job:**
   Configure a daily cron job (e.g., `02:00 AM IST`) calling:
   ```text
   GET https://biznexpedia.com/api/cron/subscriptions
   Header: Authorization: Bearer <CRON_SECRET>
   ```
   This processes subscription expiry reminders/downgrades and publishes due scheduled articles (`scheduled_for <= now()`).

---

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production application |
| `npm run start` | Start Next.js production server |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint (`next lint`) |
| `npm test` | Run automated Vitest test suite |
