# BizNexpedia — Database Design (`DATABASE_DESIGN.md`)

**Engine:** PostgreSQL (Supabase)  
**Primary Keys:** `UUID` (`gen_random_uuid()`)  
**Timestamps:** `TIMESTAMPTZ` stored in UTC (displayed in `Asia/Kolkata`)  
**Currency:** Integer `paise` (`BIGINT` / `INTEGER`) for INR

---

## 1. Entity Overview (23 Core Tables)

### Identity & Access
1. **`user_profiles`**: Extends `auth.users(id)`. Stores `full_name`, `email`, `phone_country_code` (default `+91`), `phone_number`, `city`, `state`, `timezone` (default `Asia/Kolkata`), `avatar_url`, `is_active`, timestamps.
2. **`user_roles`**: Maps `user_id` → `role` (`contributor`, `editor`, `admin`, `super_admin`), `assigned_by`, `created_at`. Unique `(user_id, role)`.

### Category Schema Engine
3. **`categories`**: 5 canonical categories (`individual`, `business`, `brand`, `organisation`, `institution`), `slug`, `name`, `description`, `icon`, `id_prefix` (`IND`, `BIZ`, `BRD`, `ORG`, `INS`), `is_paid_required`, `default_plan_amount_paise`, `validity_days`, `sort_order`, `is_active`.
4. **`category_fields`**: Dynamic field catalog per `category_id` (`field_key`, `label`, `field_type`, `placeholder`, `help_text`, `options_json` JSONB, `validation_rules` JSONB, `is_required`, `is_searchable`, `is_public`, `section_group`, `sort_order`).

### Profiles & Content
5. **`profiles`**: Core profile record:
   - Identity: `id` (UUID), `biznex_id` (unique immutable string e.g. `BNP-BIZ-2026-000001`), `slug` (unique SEO slug), `owner_user_id`, `category_id`.
   - Core Info: `display_name`, `tagline`, `overview`, `description`, `primary_industry_or_role`, `established_year`.
   - India-first Location & Contact: `address_line1`, `address_line2`, `city`, `district`, `state`, `pin_code`, `country` (default `India`), `public_email`, `public_phone_country_code` (`+91`), `public_phone`, `website_url`, `social_links` (JSONB).
   - Media Refs: `logo_url`, `cover_url`.
   - **Five Independent Status Columns**:
     - `editorial_status`: `draft | submitted | under_review | changes_requested | approved | rejected`
     - `publication_status`: `unpublished | published | suspended | archived`
     - `payment_status`: `not_required | pending | paid | failed | refunded`
     - `verification_status`: `not_requested | pending | verified | rejected | more_info_required`
     - `subscription_status`: `not_applicable | active | expiring | expired | cancelled`
   - Moderation & SEO: `is_featured`, `featured_rank`, `published_at`, `published_by`, `rejected_reason`, `suspended_reason`, `view_count`, `contact_click_count`, `seo_title`, `seo_description`, `search_vector` (`tsvector` generated/indexed), `deleted_at`, `created_at`, `updated_at`.
6. **`profile_field_values`**: `(profile_id, field_id)` unique; stores `value_text`, `value_json` (JSONB for multiselect/structured lists), updated timestamps.
7. **`profile_sections`**: Ordered rich sections per profile (`section_type`, `title`, `content`, `metadata_json`, `sort_order`, `is_visible`).
8. **`profile_media`**: Gallery and uploaded images (`media_type` `logo | cover | gallery`, `storage_bucket`, `storage_path`, `public_url`, `caption`, `alt_text`, `mime_type`, `file_size_bytes`, `sort_order`, `uploaded_by`).
9. **`profile_revisions`**: Immutable snapshots (`profile_id`, `revision_number`, `snapshot_json` JSONB, `created_by`, `reason`, `created_at`).

### Editorial Workflow & Collaboration
10. **`submissions`**: Tracks each editorial submission cycle (`profile_id`, `revision_id`, `submitted_by`, `assigned_reviewer_id`, `status`, `submitted_at`, `reviewed_at`, `decision_summary`).
11. **`correction_notes`**: Private/actionable editorial notes (`submission_id`, `profile_id`, `author_id`, `field_key`, `note`, `is_resolved`, `resolved_at`, `created_at`).
12. **`submission_events`**: Chronological state transition log (`profile_id`, `submission_id`, `actor_id`, `actor_role`, `event_type`, `from_status`, `to_status`, `note`, `metadata_json`, `created_at`).

### Payments & Subscriptions
13. **`payments`**: (`profile_id`, `user_id`, `plan_code`, `amount_paise`, `currency` default `'INR'`, `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature_verified` boolean, `status` `pending | paid | failed | refunded`, `payment_method`, `failure_reason`, `refund_id`, `refund_amount_paise`, `reconciliation_notes`, `paid_at`, `created_at`, `updated_at`).
14. **`payment_webhook_events`**: Idempotency table (`razorpay_event_id` UNIQUE, `event_type`, `payload_json`, `signature_valid`, `processed_at`, `processing_error`, `created_at`).
15. **`subscriptions`**: (`profile_id`, `user_id`, `payment_id`, `plan_name`, `status` `active | expiring | expired | cancelled`, `starts_at`, `ends_at`, `auto_renew`, `last_reminder_sent_at`, `cancelled_at`, `expired_processed_at`, `created_at`, `updated_at`).

### Independent Verification
16. **`verification_requests`**: (`profile_id`, `user_id`, `status` `pending | verified | rejected | more_info_required`, `applicant_statement`, `official_registration_number`, `reviewer_id`, `reviewer_notes`, `more_info_request`, `reviewed_at`, `created_at`, `updated_at`).
17. **`verification_documents`**: Private storage metadata (`verification_request_id`, `profile_id`, `uploaded_by`, `document_type`, `storage_bucket` `'verification-documents'`, `storage_path`, `file_name`, `mime_type`, `file_size_bytes`, `created_at`). Never exposed in public RLS or public API responses.

### Analytics, Feedback, Notifications & Governance
18. **`profile_views`**: Raw event log (`profile_id`, `event_type` `'view' | 'contact_click'`, `viewer_hash`, `referrer`, `user_agent_summary`, `created_at`).
19. **`daily_profile_stats`**: Aggregated daily metrics (`profile_id`, `stat_date`, `views_count`, `contact_clicks_count`) with unique `(profile_id, stat_date)`.
20. **`reviews`**: Optional verified/moderated public feedback or editorial quality reviews (`profile_id`, `author_user_id`, `rating`, `title`, `body`, `status` `'pending' | 'approved' | 'rejected'`, `moderated_by`, `created_at`).
21. **`notifications`**: In-app & email dispatch tracking (`user_id`, `profile_id`, `type`, `title`, `message`, `action_url`, `is_read`, `email_status` `'not_configured' | 'queued' | 'sent' | 'failed'`, `created_at`).
22. **`admin_settings`**: Key-value platform config (`setting_key` UNIQUE, `setting_value` JSONB, `description`, `is_public`, `updated_by`, `updated_at`) for pricing, free/exempt categories, renewal grace period, maintenance flags.
23. **`audit_logs`**: Security and compliance trail (`actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `details_json` JSONB, `ip_address`, `created_at`).

---

## 2. Indexing & Search Strategy

- GIN full-text index on `profiles.search_vector` (`display_name`, `tagline`, `overview`, `city`, `state`, `primary_industry_or_role`, `biznex_id`).
- Composite B-tree indexes on `profiles(publication_status, category_id, state, city)` and `profiles(owner_user_id, deleted_at)`.
- Partial index for public discovery: `WHERE publication_status = 'published' AND deleted_at IS NULL`.
- Unique indexes on `profiles(biznex_id)`, `profiles(slug)`, `payment_webhook_events(razorpay_event_id)`, and `payments(razorpay_order_id)`.

---

## 3. Row Level Security (RLS) Summary

- **Public (`anon` / unauthenticated):**
  - `SELECT` on `categories`, `category_fields`, `profiles` (only `publication_status = 'published' AND deleted_at IS NULL`), `profile_field_values` / `profile_sections` / `profile_media` (joined to published profiles only), `reviews` (`status = 'approved'`), `admin_settings` (`is_public = true`).
  - **Zero access** to `verification_documents`, `verification_requests`, `payments`, `payment_webhook_events`, `correction_notes`, `audit_logs`, `user_profiles`, `user_roles`, `profile_revisions`.
- **Authenticated Contributor:**
  - Full read/update on own `user_profiles`; read own `user_roles`.
  - Create/read/update own `profiles` (update restricted by trigger/RLS so contributors **cannot** alter `editorial_status` to `approved`, `publication_status`, `verification_status`, `payment_status`, or `subscription_status`).
  - Read own `correction_notes`, `submissions`, `submission_events`, `payments`, `subscriptions`, `verification_requests`, `verification_documents`, `notifications`.
- **Admin / Super Admin (`is_admin()` helper function):**
  - Controlled read/write access across editorial, publication, verification, payments, settings, analytics, and audit logs.
  - Webhook and cron routes use server-side `service_role` client strictly inside verified API route handlers.
