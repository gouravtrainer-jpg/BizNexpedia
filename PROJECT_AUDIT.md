# BizNexpedia — Project Audit (`PROJECT_AUDIT.md`)

**Audit Date:** 2026-12-17  
**Workspace Path:** `c:\Users\vaibh\Downloads\BizNexPedia`

---

## 1. Executive Summary

An initial full inspection of `c:\Users\vaibh\Downloads\BizNexPedia` confirms that the workspace is currently a **clean, empty project directory** (`0` files and `0` subdirectories). There is no pre-existing Next.js application, `package.json`, backend routes, database migrations, UI components, or environment configuration inside the workspace.

Because this is a greenfield repository, **BizNexpedia** will be built from the ground up following the approved modular monolithic Next.js + TypeScript + Tailwind CSS + shadcn/ui + Supabase + Razorpay architecture.

---

## 2. Environment & Toolchain Inventory

| Component | Status | Observed Version / Detail |
|---|---|---|
| Operating System | Present | Windows |
| Workspace Directory | Empty (`0` files) | `c:\Users\vaibh\Downloads\BizNexPedia` |
| Node.js | Installed | `v24.13.1` |
| npm | Installed | `11.8.0` |
| pnpm | Not installed | Not available on `PATH`; `npm` will be used |
| Git | Installed | `git version 2.47.0.windows.2` |
| Git Repository Status | **Attention Needed** | `git rev-parse --show-toplevel` resolved to `C:/Users/vaibh` (the user home directory), not `BizNexPedia`. A dedicated `git init` inside `BizNexPedia` is required so project commits remain isolated from the home folder. |
| Supabase CLI | Not installed | Not found on `PATH` (SQL migrations will be authored cleanly in `supabase/migrations/` and runnable via Supabase CLI, `npx supabase`, or Supabase SQL Editor). |
| Secrets / `.env` | None present | No secrets exist in the workspace; `.env.example` will be created with placeholder variable names only. |

---

## 3. Existing Code & Features Audit

| Area | Status | Notes |
|---|---|---|
| Frontend Framework | Not initialized | Will initialize Next.js (App Router), React, TypeScript, Tailwind CSS. |
| UI Component Library | Not initialized | Will configure `shadcn/ui` primitives + `lucide-react` icons + `recharts` for analytics. |
| Forms & Validation | Not initialized | Will install `react-hook-form`, `@hookform/resolvers`, and `zod`. |
| Backend / API Routes | Not initialized | Will implement Next.js Route Handlers & Server Actions with strict server-side auth/RBAC checks. |
| Database Schema & RLS | Not initialized | No existing Supabase schema or migrations found. Full normalized PostgreSQL schema + RLS policies will be created in Phase 2. |
| Authentication & Roles | Not initialized | Will configure Supabase Auth (`@supabase/ssr`) with email/password, email verification, password reset, and RBAC (`contributor`, `editor`, `admin`, `super_admin`). |
| Storage Buckets | Not configured | Requires public `profile-media` bucket and private `verification-documents` bucket with RLS policies. |
| Payments (Razorpay) | Not configured | Server-side order creation, HMAC signature verification, and webhook idempotency to be implemented in Phase 8. |
| Existing Errors / Broken Routes | None | Clean directory; no broken routes or duplicate components exist. |
| Reusable UI Components | None | Will build a cohesive editorial + SaaS component system from scratch. |

---

## 4. Risks & Prerequisites Identified

1. **Git Isolation Risk:** Running `git` commands without initializing a repository inside `c:\Users\vaibh\Downloads\BizNexPedia` traverses up to `C:/Users/vaibh`. **Action:** Run `git init` inside `BizNexPedia` before making phase checkpoints.
2. **External Service Credentials:** Live database operations, Supabase Auth, Supabase Storage uploads, Razorpay checkout/webhooks, and transactional email delivery require external credentials in `.env.local` (never committed). Until provided, local builds, static/type checks, unit tests, and mocked integration tests will validate logic, and SQL migrations + setup guides will be kept ready to apply immediately upon credential configuration.
3. **Strict Domain Separation:** Public discovery, contributor workflows, admin governance, payment processing, and optional verification must remain decoupled across independent status columns and server-verified API boundaries.
