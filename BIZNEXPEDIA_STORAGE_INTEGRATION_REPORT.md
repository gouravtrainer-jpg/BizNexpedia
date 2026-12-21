# BizNexPedia — Phase 9 Storage Integration Report

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Target Bucket:** `article-media`  
**Protected Buckets:** `profile-media`, `verification-documents`  
**Date:** 2026-12-19  

---

## 1. Storage Configuration & RLS Verification (Read-Only Schema Inspection)

Verified live PostgreSQL policies in `storage.objects` and helper functions on `kgqkvetdhtvlkvktdind`:
- `Authorized authors upload article-media` (`INSERT`): enforces `bucket_id = 'article-media'`, `has_article_upload_entitlement()`, no `..` traversal, no leading `/`, path prefix `<auth.uid()>/articles/...`.
- `Editorial staff manage article-media` (`DELETE`): allows `is_editorial_staff()` or owner prefix `<auth.uid()>`.
- `Public read article-media` (`SELECT`): allows public reads of `article-media`.
- Quota & per-article image limit RPC `reserve_article_media_slot` (`service_role` only): serializes concurrent uploads with `pg_advisory_xact_lock`, enforcing max `10` images/article and `500 MB` author quota (`5 MB` max/image).
- Bucket preservation verified: `profile-media = 1`, `verification-documents = 0`, `article-media = 0` untouched.

---

## 2. Live Storage Test Matrix (Task 5)

| Test Case | Outcome | Evidence |
| :--- | :--- | :--- |
| Anonymous `POST /api/articles/upload` | **PASS** | Returned `401 {"error":"Unauthorized"}` (`task-2534`, `task-2637`). |
| Unauthenticated `POST /api/upload` & `POST /api/verification` | **PASS** | Both returned `401 {"error":"Unauthorized"}` (`task-2637`). |
| Authorized author upload (`article-media` HTTPS upload) | **BLOCKED** | Blocked pending confirmed GoTrue test user JWT session (`SUPABASE_SERVICE_ROLE_KEY` missing / SMTP signup rate-limited). |
| Unauthorized user & unsubscribed author upload rejection (live HTTP) | **BLOCKED** | Same test session blocker (note: local Vitest suite verified mocked entitlement logic, not counted as live HTTP). |
| Cross-user path rejection (`<other_uid>/articles/...`) | **BLOCKED** | Same test session blocker. |
| File type, magic bytes & 5 MB size validation (live HTTP) | **BLOCKED** | Same test session blocker (note: unit tests verify magic-byte checks cleanly in `tests/articles-expansion.test.ts`). |
| Atomic quota (`reserve_article_media_slot`), 10-image limit, & concurrent uploads | **BLOCKED** | Requires `SUPABASE_SERVICE_ROLE_KEY` (`reserve_article_media_slot` RPC is `service_role`-only) + confirmed test session. |
| HTTPS image retrieval & authenticated deletion | **BLOCKED** | Same live upload blocker. |
| Preservation of `profile-media` and `verification-documents` | **PASS** | Verified exact live object counts (`profile-media = 1`, `verification-documents = 0`) unchanged. |
