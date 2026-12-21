# BizNexPedia — Phase 10 Browser E2E Report

**Project:** BizNexPedia  
**Browser Automation:** Google Chrome Headless via CDP (`phase7-browser-e2e.mjs`, `task-2675`)  
**Date:** 2026-12-19  

---

## 1. Public, Navigation & Guard Browser Results (`task-2675`)

| Route / Flow | Viewport | Outcome | Observed Measurements |
| :--- | :--- | :--- | :--- |
| `/` | `1440×900` | **PASS** | `final=/`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1425/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/explore` | `1440×900` | **PASS** | `final=/explore`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1425/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/categories/individual` | `1440×900` | **PASS** | `final=/categories/individual`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1425/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/articles` | `1440×900` | **PASS** | `final=/articles`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1425/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/articles/category/technology` | `1440×900` | **PASS** | `final=/articles/category/technology`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1440/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/articles/search?q=India` | `1440×900` | **PASS** | `final=/articles/search?q=India`, `h1=1`, `nav=true`, `main=true`, `overflow=false(1440/1440)`, `brokenImgs=0`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/auth/login` (render + validation check) | `1440×900` | **PASS** | `final=/auth/login`, `h1=1`, `main=true`, `overflow=false(1440/1440)`, `remainedOnLogin=true`, `consoleErr=0`, `exc=0` |
| `/auth/register` | `1440×900` | **PASS** | `final=/auth/register`, `h1=1`, `main=true`, `overflow=false(1440/1440)`, `consoleErr=0`, `exc=0`, `net5xx=0` |
| `/dashboard/articles` (unauth redirect) | `1440×900` | **PASS** | Redirected to `/auth/login?redirect=%2Fdashboard%2Farticles`, `h1=1`, `main=true`, `consoleErr=0`, `exc=0` |
| `/admin/articles` (unauth redirect) | `1440×900` | **PASS** | Redirected to `/auth/login?redirect=%2Fadmin%2Farticles`, `h1=1`, `main=true`, `consoleErr=0`, `exc=0` |
| Mobile routes (`/`, `/articles`, `/explore`, `/auth/login`) | `390×844` | **PASS** | `overflow=false(390/390)` across all 4 routes; `TOTAL_CONSOLE_ERRORS=0`, `TOTAL_EXCEPTIONS=0`, `TOTAL_NET5XX=0` |

---

## 2. Authenticated Browser Journeys (Task 8)

| Journey | Classification | Blocker |
| :--- | :--- | :--- |
| Full UI Registration → Login → Logout | **BLOCKED** | Hosted GoTrue `mailer_autoconfirm:false` + `429 over_email_send_rate_limit` + missing `SUPABASE_SERVICE_ROLE_KEY`. |
| Contributor / Reader / Author Dashboard UI | **BLOCKED** | Requires confirmed authenticated user sessions. |
| Rich-text Article Editor, Draft Autosave & Submission UI | **BLOCKED** | Requires approved author session. |
| Admin Dashboard, Moderation UI, Published Article Detail & Author Public Profile UI | **BLOCKED** | Requires test admin/author sessions to publish & inspect live article + author pages. |
