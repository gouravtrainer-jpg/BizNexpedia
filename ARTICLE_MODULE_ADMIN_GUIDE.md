# BizNexpedia — Article Module Admin & Editorial Guide (`ARTICLE_MODULE_ADMIN_GUIDE.md`)

**Portal URL:** `/admin/articles`  
**Role Separation:**
- **`editor`**: Can create/edit articles, view previews, move articles to `under_review`, request corrections (`changes_requested`), approve (`approved`), and reject (`rejected`). Cannot publish/unpublish/schedule/feature/archive, cannot manage author applications/suspensions, and cannot alter pricing/quotas.
- **`admin` & `super_admin`**: Full access to `/admin/articles/**` including publishing, scheduling, Editor's Picks, Author Applications & Suspensions (`/admin/articles/authors`), Comments Moderation (`/admin/articles/comments`), Review Moderation (`/admin/articles/reviews`), Taxonomy & Quotas (`/admin/articles/categories`), and Analytics (`/admin/articles/analytics`).

---

## 1. Editorial Review & Publishing Lifecycle
1. Open **Articles Pending Review** (`/admin/articles?editorial=submitted`).
2. Inspect the draft via **Manage** (`/admin/articles/[id]/edit`) or **Preview** (`/admin/articles/[id]/preview`).
3. Take an editorial action:
   - **Start Review**: Moves status to `under_review`.
   - **Request Changes**: Requires clear feedback note (`>= 5` chars); sets status to `changes_requested`, logs event, and dispatches an in-app/email notification to the author.
   - **Approve Article**: Marks `editorial_status = 'approved'`.
   - **Reject**: Declines submission with reason stored privately.
4. *(Administrators Only)* Publish immediately (**Publish Live**), schedule (**Schedule Publication** for future timestamp, processed by `/api/cron/subscriptions`), mark **Featured** or **Editor's Pick**, or **Unpublish** / **Archive**.
5. **Revision Recovery:** Under **Saved Revisions**, click **Restore #N** to roll back to an earlier snapshot safely as an audited revision.

---

## 2. Managing Author Applications & Accounts (`/admin/articles/authors`)
1. Review applicant full name, areas of expertise, writing interests, bio, and portfolio URLs.
2. **Approve**: Creates/activates their `article_authors` profile (with public `/articles/author/[slug]` URL) and notifies the applicant. *(Independent from subscription purchase.)*
3. **Request Info / Reject**: Sends feedback notification to the applicant.
4. **Suspend / Restore Author**: Immediately revokes or restores `is_approved_author` & `status` and logs the audit trail while keeping storage usage stats visible.

---

## 3. Moderation, Taxonomy & Quota Settings
- **Categories & Subcategories (`/admin/articles/categories`):** Create top-level categories or subcategories (`parent_id`), add topic tags, and configure comment/review moderation mode (`immediate` vs `pre_moderated`).
- **Author Monetization & Media Limits (`/admin/articles/categories`):** Configure Author Plan price (INR), validity days, grace period days, `max_images_per_article` (default `10`), `max_image_size_bytes` (default `5 MB`), `max_author_storage_bytes` (default `500 MB`), and toggle `require_paid_for_author_uploads`.
- **Comments, Reviews & Article Reports:** Moderate comments (`/admin/articles/comments`), written reviews (`/admin/articles/reviews`), and article abuse reports (`/admin/articles/authors`).
