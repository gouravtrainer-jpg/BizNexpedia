# BizNexpedia — Brand (`BRD`) Profile Enhancement Report

- **Date:** 2026-12-27
- **Repository Baseline:** `origin/main` (deployed commit `8ebff262e6c46506244758a41730ce5be0cc9a20`)
- **Supabase Target:** `Nexpediawebsite` (`kgqkvetdhtvlkvktdind`, `ap-south-1`, PostgreSQL `17.12.0.002`)
- **Reference Specification:** `BizNexPedia_Brand_Category_Audit (1).docx`

---

## 1. Existing vs. Enhanced Brand Architecture Comparison

| Area | Legacy State (`kgqkvetdhtvlkvktdind` Baseline) | Enhanced Brand (`BRD`) Implementation |
|---|---|---|
| **Database Fields (`category_fields`)** | `5` fields (`sort_order` `1..5`): `parent_company`, `brand_category`, `flagship_offerings`, `origin_story`, `distribution_channels` | Preserves all `5` legacy fields (`1..5`) + **`28`** structured fields (`6..33`) applied via [202612280001_brand_profile_enhancement.sql](file:///c:/Users/vaibh/Downloads/BizNexPedia/supabase/migrations/202612280001_brand_profile_enhancement.sql) (`20261227111131`, `33` total live BRD fields) |
| **Form Experience** | Generic field renderer (`DynamicProfileEditor`) | Dedicated 7-section [BrandProfileForm](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/brand-profile-form.tsx) wired in [dynamic-profile-editor.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/dynamic-profile-editor.tsx) |
| **Identity & Origin** | `display_name`, `tagline`, `overview`, `origin_story`, `brand_category` | Adds Brand Logo/Cover uploader, Year Established, and separate **Brand Origin** (`brand_origin_city/state/country`) |
| **Ownership & Leadership** | `parent_company` only | Adds `legal_company_name`, `ownership_type`, repeatable **Founders & Co-Founders** (`founders_list`), repeatable **Leadership** (`leadership_list`); zero financial/tax turnover/GST/PAN mandates |
| **Products, Services & Market** | Flat text `flagship_offerings` & free-text `distribution_channels` | Adds repeatable `products_list`, repeatable `services_list`, `brand_usp`, `target_audience`, `customer_segment`, `industry_segment`, `market_presence`, multi-select `distribution_channels` + `distribution_channels_other`, repeatable `operational_locations` |
| **Authority & Expansion** | Not modeled | Adds repeatable `awards_recognition`, `brand_certifications`, `brand_milestones`, `strategic_partnerships`, Franchise/Dealership availability + inquiry link, and `csr_initiatives` (editorial disclaimer; never auto-verifies) |
| **Location & Public Contact** | Headquarters fields + flat socials | Consolidated single HQ (`address_line1..pin_code`, separate from Brand Origin) + single canonical Public Contact & Socials section (`website`, `email`, `phone`, `whatsapp`, `linkedin`, `instagram`, `facebook`, `youtube`, `x`, `google_maps`) |
| **Media & Gallery** | Generic upload tab | Dedicated Section 6 managing Brand Logo, Cover Image, and Brand Gallery in `profile-media` with pre-save previews, replacement, and deletion |
| **Verification & SEO** | `seo_title`, `seo_description` | Adds read-only Verification & Editorial Badges, automatic **Last Verified Date** (`getLatestProfileVerifiedDate`), handoff to `/dashboard/verification`, repeatable `official_references`, custom sections, auto-fill + manual `seo_keywords`, `canonical_url`, `og_image_url`, and Declaration |

---

## 2. Backend, Public Rendering & Admin Review Integration

- **Validation & Normalization (`src/lib/profiles/brand.ts`):**
  - Enforces valid integer years (`1800..current+1`), ownership types, market presence options, and strict `http(s)` URL checks (`sanitizeStrictHttpUrl`) rejecting `javascript:`, `ftp://`, `data:`, etc.
  - Preserves legacy `Shridha BrandLift Technologies` (`dd3c403f-d1e9-4782-ada9-1373c70d3544`) array/text values seamlessly.
- **Profile APIs:**
  - `POST /api/profiles` ([route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/route.ts)) allows incomplete Brand drafts while normalizing attributes and deriving `primary_industry_or_role`.
  - `PATCH /api/profiles/[id]` ([route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/route.ts)) normalizes Brand fields for both live drafts and post-approval `profile_edit_requests` staged snapshots.
  - `POST /api/profiles/[id]/submit` ([route.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/api/profiles/%5Bid%5D/submit/route.ts)) runs `validateBrandSubmission()` cleanly on both standard submit and staged edit submit.
- **Public View & Discovery:**
  - [PublicProfileView](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/public/profile-view.tsx) renders Brand Identity, Origin, Founders/Leadership, Products/Services/USP/Market Presence, Awards/Certs/Milestones/Partnerships/Franchise/CSR, and Official Sources cleanly, hiding empty blocks and displaying **Last Verified** (`lastVerifiedDate`) strictly when `verification_status === 'verified'`.
  - [profiles/[slug]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(public)/profiles/%5Bslug%5D/page.tsx) wires `seo_keywords`, `canonical_url`, `og_image_url`, and `lastVerifiedDate`.
- **Admin Dashboard:**
  - [admin/profiles/[id]/page.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/app/(admin)/admin/profiles/%5Bid%5D/page.tsx) displays a dedicated **Brand Profile, Leadership & Official Sources Review** summary card alongside staged diff comparison and independent verification controls.

---

## 3. Production Migration & Release Status

1. **Brand Database Migration (`kgqkvetdhtvlkvktdind`):** **APPLIED & VERIFIED** (`20261227111131`, `16/16` migrations applied under explicit owner backup waiver). Confirmed `33` Brand fields (`sort_order 1..33`, `0` duplicate fields), `6` active categories (`IND=27, BIZ=6, BRD=33, ORG=5, INS=5, DOC=15`), `43/43` RLS tables, `10` storage policies, `Shridha BrandLift Technologies` (`dd3c403f-d1e9-4782-ada9-1373c70d3544`) intact, `get_public_profiles()` executable & verified, and zero new security/performance warnings.
2. **GitHub Push & Hostinger Deployment:** Pushed verified Brand release (`BRD-01`) as commit `8ebff26` to `origin/main` and confirmed live deployment on `https://biznexpedia.com` (`https://biznexpedia.com/profiles/shridha-brandlift-technologies-1871ac` serves the new 7-section `PublicProfileView`, `/explore` renders `Brand USP`, and `/api/health` returns `200`).
