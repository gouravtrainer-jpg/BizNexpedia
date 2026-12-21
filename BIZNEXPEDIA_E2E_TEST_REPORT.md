# BizNexpedia — Phase 7 Browser End-to-End Test Report

**Browser Tool:** Headless Google Chrome (`--headless=new` over Chrome DevTools Protocol, desktop `1440x900` & mobile `390x844`)  
**Target Server:** Next.js `15.5.31` production server (`http://127.0.0.1:3098`) connected to `kgqkvetdhtvlkvktdind` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).

---

## 1. Desktop (`1440x900`) & Mobile (`390x844`) Route Verification

| Route | Desktop Result | Mobile (`390x844`) | Broken Images | Uncaught Exceptions | HTTP 5xx | Classification |
|---|---|---|---|---|---|---|
| `/` (Homepage) | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1425/1440`) | overflow `false` (`390/390`) | `0` | `0` | `0` | **PASS** |
| `/explore` | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1425/1440`), `consoleErr=2` (RSC prefetch) | overflow `false` (`390/390`) | `0` | `0` | `0` | **PASS** *(non-blocking prefetch warning)* |
| `/categories/individual` | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1425/1440`), `consoleErr=2` (RSC prefetch) | — | `0` | `0` | `0` | **PASS** *(non-blocking prefetch warning)* |
| `/articles` | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1425/1440`) | overflow `false` (`390/390`) | `0` | `0` | `0` | **PASS** |
| `/articles/category/technology` | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1440/1440`), `consoleErr=1` | — | `0` | `0` | `0` | **PASS** |
| `/articles/search?q=India` | `200`, `h1=1`, `nav=true`, `main=true`, overflow `false` (`1440/1440`), `consoleErr=1` | — | `0` | `0` | `0` | **PASS** |
| `/auth/login` | `200`, overflow `false` (`1440/1440`), `h1=0`, `main=false`, form submit stays on `/auth/login` | overflow `false` (`390/390`) | `0` | `0` | `0` | **PASS** *(minor a11y note)* |
| `/auth/register` | `200`, overflow `false` (`1440/1440`), `h1=0`, `main=false` | — | `0` | `0` | `0` | **PASS** *(minor a11y note)* |
| `/dashboard/articles` (unauth) | Redirected to `/auth/login?redirect=%2Fdashboard%2Farticles` | — | `0` | `0` | `0` | **PASS** |
| `/admin/articles` (unauth) | Redirected to `/auth/login?redirect=%2Fadmin%2Farticles` | — | `0` | `0` | `0` | **PASS** |

---

## 2. Browser Observations & Blocked Interactive Flows

1. **RSC Prefetch Console Warnings (`TOTAL_CONSOLE_ERRORS=7`):** Next.js `<Link>` prefetches `/dashboard` and `/dashboard/profiles/new` in page navigation/CTAs; for unauthenticated sessions, `middleware.ts` responds with a `307` redirect to `/auth/login`, causing Chrome to log `"Failed to fetch RSC payload for .../dashboard ... Falling back to browser navigation"` (`0` uncaught exceptions and `0` broken navigations). Setting `prefetch={false}` on protected dashboard links eliminates this browser console noise.
2. **Auth Landmark Accessibility:** `/auth/login` and `/auth/register` rendered cleanly with `0` horizontal overflow, `remainedOnLogin: true` on blank submit, and `email` input present, though adding an explicit semantic `<h1>` and `<main>` wrapper on auth pages would improve screen-reader landmark structure.
3. **Authenticated Dashboard, Article Editor & Admin Browser Walkthrough (`NOT TESTED` / `BLOCKED`):**
   - Full browser testing of logged-in `/dashboard/articles`, rich-text autosave UI, cover/inline image upload preview UI, `/admin/articles`, and published `/articles/[slug]` + `/articles/author/[slug]` UI was **NOT TESTED** interactively in Chrome because live authenticated admin/upload routes depend on missing `SUPABASE_SERVICE_ROLE_KEY` and test account sessions were not persisted to production.
