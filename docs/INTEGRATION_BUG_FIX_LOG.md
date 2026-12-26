# BizNexpedia — Integration Bug Fix Log

- **Date:** 2026-12-26
- **Scope:** Issues verified and fixed during end-to-end codebase & live production integration audit (following base release `b29fc9f`).

---

## Previously Shipped Fixes Included in `b29fc9f` (`BUG-01` – `BUG-05`)
Full details remain recorded in [BUG_FIX_LOG.md](file:///c:/Users/vaibh/Downloads/BizNexPedia/docs/BUG_FIX_LOG.md):
- **`BUG-01` (High):** Blocked non-admin `account_type` tampering in `PATCH /api/account` (`403`) & read-only Account Type in `AccountSettingsForm`.
- **`BUG-02` (High):** Fixed `0.0.0.0` / `localhost` post-signout redirect behind proxies via `resolveSafeAppOrigin(request)` in `src/lib/auth/oauth.ts`.
- **`BUG-03` (Medium-High):** Allowed contributors with draft authoring rights to restore revisions of their own editable draft articles.
- **`BUG-04` (Medium):** Prevented `500` FK errors and self-reporting in `POST /api/articles/comments/[commentId]/report`.
- **`BUG-05` (Medium):** Added bounded read-only database connectivity check & safe integration flags to `GET /api/health`.

---

## Newly Fixed Issues (`INT-01` – `INT-02`, Local Working Tree Pending Push)

### `INT-01` — Doctor Form "Preview Profile" Unavailable Before First Draft Save / Stale Previews
- **Severity:** Low-Medium (UX / Spec Compliance)
- **Root Cause:** In [doctor-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/doctor-profile-form.tsx), both the header bar and Section 8 (`Declaration & Submission`) rendered **Preview Profile** as `<Link href="/dashboard/profiles/${profileId}/preview">` gated strictly on `Boolean(profileId)`, hiding the button on unsaved drafts and skipping unsaved form edits when `profileId` existed.
- **Files Changed:**
  - [doctor-profile-form.tsx](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/components/forms/doctor-profile-form.tsx)
  - [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts)
- **Fix Implemented:** Added `handlePreviewProfile()` so editable Doctor forms always render **Preview Profile** alongside **Save Draft** and **Submit for Review**, save valid draft changes cleanly via `saveDraft({ skipRedirect: true })`, and route directly to `/dashboard/profiles/[id]/preview` (preserving read-only `<Link>` preview when locked).
- **Regression Test:** Updated Section 8 SSR markup test in [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts) to assert all three buttons (`Save Draft`, `Preview Profile`, `Submit for Review`) render even on initial new-profile state without an existing `profileId`.

### `INT-02` — Fallback `accountType` Inference Misclassified Metadata-Less `doctor` Owners
- **Severity:** Low-Medium (Entitlement Consistency)
- **Root Cause:** While `inferAccountTypeFromCategorySlug()` mapped both `"individual"` and `"doctor"` to `"individual"`, `getUserAccountEntitlement()` fallback inference at line 494 checked `s !== "individual"`, treating an owner with only a `"doctor"` profile and absent `user_profiles.account_type` / `user_metadata.account_type` as `"business"`.
- **Files Changed:**
  - [account-entitlements.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/src/lib/subscriptions/account-entitlements.ts#L494-L496)
  - [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts)
- **Fix Implemented:** Changed fallback condition to `s && s !== "individual" && s !== "doctor"` so Doctor-only owners infer `"individual"` consistently.
- **Regression Test:** Added unit test `"infers individual account_type fallback for Doctor-only owners when account metadata is absent"` in [doctor-profile.test.ts](file:///c:/Users/vaibh/Downloads/BizNexPedia/tests/doctor-profile.test.ts).
