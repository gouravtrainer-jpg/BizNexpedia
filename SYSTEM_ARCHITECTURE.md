# BizNexpedia — System Architecture (`SYSTEM_ARCHITECTURE.md`)

**Product:** BizNexpedia — *Knowledge. Discovery. Professional Identity.*  
**Primary Market:** India (extensible for international expansion)  
**Architecture Style:** Modular Monolith on Next.js App Router + Supabase + Razorpay

---

## 1. High-Level Architecture

```
+-------------------------------------------------------------------------+
|                           CLIENT BROWSERS                               |
|   Public Visitors          Contributors              Administrators     |
+-----------+----------------------+-------------------------+------------+
            |                      |                         |
            v                      v                         v
+-------------------------------------------------------------------------+
|                   NEXT.JS APP ROUTER (Vercel Edge/Node)                 |
|                                                                         |
|  +------------------+  +-------------------+  +----------------------+  |
|  | Public Website   |  | Contributor Portal|  | Admin SaaS Portal    |  |
|  | - Home / Explore |  | - Multi-profile   |  | - 18 Admin Modules   |  |
|  | - Search/Filters |  | - Dynamic Forms   |  | - Review & Revisions |  |
|  | - 5 Category     |  | - Media Upload    |  | - Publish / Suspend  |  |
|  |   Profile Pages  |  | - Corrections     |  | - Verification/Audit |  |
|  | - SEO / Sitemap  |  | - Billing/Verify  |  | - Analytics/Settings |  |
|  +--------+---------+  +---------+---------+  +----------+-----------+  |
|           |                      |                       |              |
|  +--------v----------------------v-----------------------v-----------+  |
|  |            MIDDLEWARE & SERVER AUTHORIZATION LAYER                |  |
|  |  - Session refresh (@supabase/ssr)                                |  |
|  |  - Role-based route guards & API RBAC checks                      |  |
|  |  - Rate limiting, Zod input validation, state-machine guards      |  |
|  +--------+-----------------------------+----------------+-----------+  |
+-----------|-----------------------------|----------------|--------------+
            |                             |                |
            v                             v                v
+-----------------------+     +---------------------+   +-----------------+
|   SUPABASE PLATFORM   |     |   RAZORPAY GATEWAY  |   | CRON / SCHEDULE |
| - PostgreSQL + RLS    |     | - Orders API (INR)  |   | - Expiry checks |
| - Supabase Auth       |     | - HMAC Verify       |   | - Reminders     |
| - Storage:            |     | - Webhooks (idemp.) |   | - Auto-unpublish|
|   * profile-media     |     +---------------------+   +-----------------+
|   * verification-docs |
+-----------------------+
```

---

## 2. Core Architectural Modules

### 2.1 Public Discovery Module (`/`, `/explore`, `/categories/[slug]`, `/profiles/[slug]`, `/sitemap.xml`, `/robots.txt`)
- Server-rendered and dynamically queried pages reading **only** `publication_status = 'published'` and `deleted_at IS NULL` profiles.
- Exposes zero private fields (`internal_notes`, `correction_notes`, payment records, verification documents, or personal contributor email/phone unless explicitly opted-in as public contact info).
- Supports category-specific profile presentation across:
  1. **Individuals**
  2. **Businesses**
  3. **Brands**
  4. **Organisations**
  5. **Institutions**
- Tracks anonymized profile views and contact button clicks via dedicated server endpoints (`POST /api/analytics/track`).

### 2.2 Authentication & RBAC Module (`/auth/*`, `src/lib/auth/`)
- Powered by Supabase Auth (email + password, email verification callback, forgot/reset password).
- `user_profiles` stores account metadata (`full_name`, `phone`, `default_country_code` `+91`, `timezone` `Asia/Kolkata`).
- `user_roles` decouples role assignments (`contributor`, `editor`, `admin`, `super_admin`) with strict RLS so users cannot escalate their own roles.
- Server-side `requireAuth()` and `requireRole([...])` helpers validate session + DB role on every protected Route Handler and Server Action.

### 2.3 Dynamic Profile Engine (`categories`, `category_fields`, `profiles`, `profile_field_values`, `profile_sections`, `profile_media`)
- Rather than duplicating five independent form codebases, a shared **Dynamic Category Schema Engine** reads field definitions (`category_fields`) per category (and supports rich typed inputs: text, textarea, number, select, multiselect, URL, email, phone, Indian state/district/PIN, date/year, tags).
- Profiles share core identity fields (`biznex_id` e.g. `BNP-IND-2026-000104`, `slug`, `display_name`, `tagline`, `overview`, `description`, `city`, `district`, `state`, `pin_code`, `country`, `logo_url`, `cover_url`) plus structured `profile_field_values` and modular `profile_sections` (e.g., Leadership, Products/Services, Awards & Milestones, Accreditation, Media Gallery).
- Auto-save drafts in the contributor editor using debounced server mutations, while enforcing that only `draft` or `changes_requested` profiles can be edited directly by contributors without creating a restricted state violation.

### 2.4 Independent Five-Dimension State Machine (`src/lib/workflows/status-machine.ts`)
Every profile carries five **completely independent** status columns enforced server-side:
1. **Editorial Status:** `draft` → `submitted` → `under_review` → (`changes_requested` | `approved` | `rejected`); `changes_requested` → `submitted`.
2. **Publication Status:** `unpublished` ↔ `published` ↔ `suspended` ↔ `archived`. Only `admin`/`super_admin` (and automated expiry cron for `published` → `unpublished`) can mutate publication status, and `published` strictly requires `editorial_status === 'approved'`.
3. **Payment Status:** `not_required` | `pending` | `paid` | `failed` | `refunded`. Configurable per category/plan. Never grants editorial approval or verification.
4. **Verification Status:** `not_requested` → `pending` → (`verified` | `rejected` | `more_info_required`). Managed independently via `verification_requests` and private `verification_documents`.
5. **Subscription Status:** `not_applicable` | `active` | `expiring` | `expired` | `cancelled`.

### 2.5 Revision, Correction & Audit System
- On submission or resubmission, an immutable snapshot is saved to `profile_revisions`.
- Admins requesting corrections insert a record into `correction_notes` (visible to the owning contributor and admins) and log a `submission_events` timeline entry.
- Every sensitive admin/payment/security action writes to `audit_logs` with actor ID, action type, target entity, IP/user-agent metadata, and before/after summary.

### 2.6 Razorpay Payments & Subscription Lifecycle
- Amounts stored strictly as **integer paise** (e.g., `₹1,499` = `149900`).
- Flow: Client requests checkout → Server validates ownership + active pricing from `admin_settings` / plans → Server creates Razorpay order via secret key → Client opens Razorpay Checkout with public key ID → Client submits `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` to `/api/payments/verify` → Server verifies HMAC-SHA256 signature before updating `payments` and `subscriptions`.
- Webhook endpoint `/api/webhooks/razorpay` verifies `X-Razorpay-Signature` on raw body, records `event_id` in `payment_webhook_events` for idempotency, and reconciles `payment.captured`, `payment.failed`, and `refund.processed`.
- Scheduled Cron Endpoint (`/api/cron/subscriptions`) authenticated by `CRON_SECRET` marks `expiring` subscriptions (sending reminders), transitions `expired` subscriptions, and automatically unpublishes paid profiles whose grace/validity window has elapsed while preserving all data.

---

## 3. Repository Directory Structure (Planned)

```
BizNexPedia/
├── src/
│   ├── app/
│   │   ├── (public)/              # Homepage, explore, categories, profiles/[slug], legal pages
│   │   ├── (auth)/                # Login, register, forgot-password, reset-password, verify
│   │   ├── (contributor)/         # Contributor dashboard, profile wizard, billing, verification
│   │   ├── (admin)/               # 18-module Admin SaaS portal
│   │   └── api/                   # Route handlers (auth, profiles, admin, payments, webhooks, cron, upload, analytics)
│   ├── components/
│   │   ├── ui/                    # shadcn/ui primitives
│   │   ├── layout/                # Navbar, Footer, ContributorSidebar, AdminSidebar
│   │   ├── public/                # Hero, SearchBar, ProfileCard, CategoryViews
│   │   ├── forms/                 # DynamicCategoryForm, MediaUploader, IndiaLocationFields
│   │   ├── admin/                 # ReviewPanel, AnalyticsCharts, Tables
│   │   └── shared/                # StatusBadge, VerifiedBadge, EmptyState, Pagination
│   ├── lib/
│   │   ├── supabase/              # browser client, server client, admin service client
│   │   ├── auth/                  # session, RBAC guards
│   │   ├── workflows/             # status state machines, BizNexpedia ID generator
│   │   ├── razorpay/              # order creation, HMAC & webhook verification
│   │   ├── india/                 # states, districts, +91 helpers, INR formatters, IST timezone
│   │   ├── validation/            # Zod schemas
│   │   ├── security/              # sanitization, rate-limit, audit logger
│   │   └── notifications/         # in-app & optional email adapter
│   └── types/                     # TypeScript domain & DB types
├── supabase/
│   ├── migrations/                # Version-controlled PostgreSQL + RLS migrations
│   └── seed.sql                   # Categories, category_fields, default admin_settings
├── tests/                         # Unit, API, workflow, RBAC, and E2E tests
├── docs/                          # Deployment & operations guides
├── .env.example                   # Placeholder environment variable names only
└── *.md                           # Architecture, DB, Roadmap, Security docs
```
