# BizNexpedia — Article Subscription & Monetization Rules (`ARTICLE_MODULE_SUBSCRIPTION_RULES.md`)

**Payment Gateway:** Razorpay (INR integer paise, server-side order creation, HMAC signature verification, idempotent webhook processing)  
**Isolated Billing Tables:** `public.article_payments` & `public.article_subscriptions` *(strictly decoupled from directory `public.payments` / `public.subscriptions` which require `profile_id`)*

---

## 1. Core Commercial & Editorial Rules

1. **Free Public Reading:** Guests and registered users can read all published articles without paying.
2. **Free Engagement:** Commenting, replying, 1–5★ rating, and reviewing are free for any logged-in account.
3. **Independence of Payment and Editorial Approval:**
   - Purchasing an Author Media subscription **never** automatically grants `article_authors` approval or publishing rights.
   - Author approval (`is_approved_author = TRUE` and `status = 'approved'`) is evaluated independently by editorial administrators.
   - Payment never guarantees editorial approval or publication of submitted articles.
4. **Paid Photo Upload Entitlement (`public.has_article_upload_entitlement()`):**
   - Controlled by `admin_settings['article_monetization_config']` (defaults: `149900` paise / INR 1,499, `365` days validity, `7` days grace period, `10` images/article, `5 MB`/image, `500 MB` author quota, `require_paid_for_author_uploads = true`).
   - Editorial staff (`editor`, `admin`, `super_admin`) can upload for editorial operations without personal subscription billing.
   - External approved authors require an `active` (or within grace period `expiring`) `article_subscriptions` row when `require_paid_for_author_uploads = true`.

---

## 2. Concurrent Quota Enforcement & Lifecycle

- **Concurrency-Safe Reservation:** `POST /api/articles/upload` invokes `public.reserve_article_media_slot(...)` which acquires `pg_advisory_xact_lock(hashtext('article_media:' || user_id))`, checks non-deleted storage usage (`<= 500 MB`) and active article media count (`<= 10`) before writing object bytes.
- **Renewal & Expiry (`POST /api/cron/subscriptions`):**
  - Sends renewal reminder notifications when approaching expiry.
  - Marks overdue `article_subscriptions` as `expired` after `ends_at + grace_period_days`.
  - **Preservation Guarantee:** Expired subscriptions **stop new uploads** (`403`) until renewed, while **never deleting** existing `article-media` objects or unpublishing live articles.
- **Razorpay Settlement & Refunds:**
  - Checkout routes `/api/articles/subscriptions/create-order` & `/api/articles/subscriptions/verify` and Razorpay webhook RPCs `process_razorpay_payment_captured` / `_failed` / `_refunded` settle `article_payments` and activate `article_subscriptions` idempotently (`idx_article_subscriptions_unique_payment` prevents duplicate activation on race).
  - Full refunds cancel the linked `article_subscriptions` row cleanly inside the same PostgreSQL transaction.
