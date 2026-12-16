# BizNexpedia — Implementation Roadmap (`IMPLEMENTATION_ROADMAP.md`)

This roadmap executes the BizNexpedia build in 12 controlled phases. Every phase ends with build/lint/typecheck/test verification, documentation updates, and a clean Git checkpoint.

---

## Phase 1 — Repository Audit & Architecture *(Current)*
- Audit existing workspace, Node/npm/Git environment, and security constraints.
- Initialize isolated Git repo inside `BizNexPedia`.
- Produce `PROJECT_AUDIT.md`, `SYSTEM_ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `IMPLEMENTATION_ROADMAP.md`, and `SECURITY_CHECKLIST.md`.

## Phase 2 — Database Schema, Migrations, RLS, Authentication & Roles
- Initialize Next.js (App Router, TypeScript, Tailwind CSS) + shadcn/ui + Lucide + Zod + React Hook Form + Recharts.
- Author version-controlled SQL migrations for all 23 tables, indexes, triggers, BizNexpedia ID sequence generator, storage buckets (`profile-media`, `verification-documents`), and strict RLS policies.
- Author `supabase/seed.sql` with all 5 categories, configurable `category_fields`, and default `admin_settings`.
- Implement Supabase SSR clients (`browser`, `server`, `service_role`), Auth pages (register, login, email verification, forgot/reset password), and server-side RBAC guards.
- Create `.env.example` (placeholders only).

## Phase 3 — Public Website, Navigation, Homepage & Category Discovery
- Build editorial design system (Deep Navy `#0B1F3A`, Royal Blue `#1D4ED8`, clean white/soft grey surfaces, restrained gold `#C59B27` accents).
- Implement responsive Navbar, Footer, Homepage (Hero, Global Search with suggestions, 5 Categories, Featured/Recent/Popular profiles, Featured Businesses & Brands, Discover by Location in India, How It Works, Benefits, CTAs), and Category Explore pages.

## Phase 4 — Dynamic Profile Creation & Media Management
- Build configurable Dynamic Form Engine driven by `category_fields` across all 5 categories.
- Add India-first fields (States/UTs, districts, PIN code validation, `+91` default phone code with international support).
- Implement logo, cover, and gallery uploads to Supabase Storage with file type/size validation and debounced draft autosave.
- Implement live profile preview before submission.

## Phase 5 — Contributor Dashboard & Submission Workflow
- Build Contributor Portal sidebar and overview dashboard (totals by editorial status, payment/subscription cards, notifications).
- Support multi-profile management per contributor.
- Implement submission flow (`draft` → `submitted`), revision snapshotting (`profile_revisions`), correction note display, editing, and resubmission (`changes_requested` → `submitted`).

## Phase 6 — Admin Portal & Editorial Review Workflow
- Build SaaS-style Admin Portal covering all 18 modules.
- Implement profile review workspace: inspect all fields, media, revisions, and submission timeline; approve, reject with reason, request corrections with private/actionable note, publish, unpublish, suspend, archive, and restore.
- Enforce server-side state-machine transitions and audit logging.

## Phase 7 — Public Profile Pages, Search, Filters & SEO
- Build dedicated, rich public profile experiences tailored per category (`/profiles/[slug]`) with BizNexpedia ID badge and verified badge (only when `verification_status === 'verified'`).
- Implement full-text & multi-facet search (`/explore`) filtering by category, name, city, state, industry/profession, and category-specific attributes with pagination.
- Implement Next.js dynamic `metadata`, OpenGraph, canonical URLs, JSON-LD structured data, `sitemap.ts`, and `robots.ts`.

## Phase 8 — Razorpay Payment Integration
- Implement configurable INR pricing in `admin_settings` (supporting free/exempt categories).
- Build server-side Razorpay order creation (`/api/payments/create-order`), HMAC signature verification (`/api/payments/verify`), idempotent webhook handler (`/api/webhooks/razorpay`), refund/reconciliation tracking, and contributor payment receipts.

## Phase 9 — Subscriptions, Renewal & Expiry Automation
- Implement `subscriptions` lifecycle (`active`, `expiring`, `expired`, `cancelled`), renewal history, and expiry reminder dispatch.
- Build `/api/cron/subscriptions` (Vercel Cron compatible, secured by `CRON_SECRET`) to mark expiring subscriptions, expire overdue ones, and automatically unpublish applicable paid profiles while preserving content and history.
- Enable admin reactivation controls.

## Phase 10 — Verification & Notifications
- Build optional Verification Request flow for contributors with private document uploads (`verification-documents` bucket).
- Build Admin Verification Review queue (approve, reject, request more info) using signed URLs for private documents.
- Build unified in-app Notification Center + optional email provider adapter (explicitly gated on env configuration).

## Phase 11 — Analytics, Audit Logs & Platform Settings
- Build Admin Analytics dashboard with Recharts (daily/monthly views, contact clicks, profiles by category, revenue summaries, subscription breakdown).
- Implement Audit Logs viewer, Roles & Permissions management, and Platform Settings editor.

## Phase 12 — Security Testing, E2E Testing, Performance & Deployment Preparation
- Write and execute comprehensive automated tests (auth, RBAC, workflows, state transitions, payment signatures, webhook idempotency, subscription expiry, verification privacy, search/filters, responsive checks).
- Optimize queries, image loading, caching boundaries (`no-store` on private/admin data).
- Author complete Vercel + Supabase + Razorpay + Cron + DNS + Backup deployment guide (`docs/DEPLOYMENT.md`).
