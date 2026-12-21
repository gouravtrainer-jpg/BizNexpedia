# BizNexpedia — Article Author & Contributor Guide (`ARTICLE_MODULE_AUTHOR_GUIDE.md`)

**Workspace URL:** `/dashboard/articles`  
**Public Knowledge Hub:** `/articles`

---

## 1. Free Reader Participation vs Approved Author Access
- **Free Registered Users:** Can read all published articles, submit 1–5★ ratings (once per article), write reviews, post threaded comments/replies, edit/delete their own comments, and report abuse. No payment or author approval is needed.
- **Applying to Become an Author:**
  1. Visit `/dashboard/articles` while signed in.
  2. Complete the **Author Application** form (Full Name, Areas of Expertise, Writing Interests, Short Bio, Portfolio URLs).
  3. Track status (`pending`, `more_info_required`, `approved`, or `rejected`) directly in `/dashboard/articles` and respond if editors request more details.

---

## 2. Creating, Autosaving & Resubmitting Articles
1. Approved authors see the **Article Editor** directly at `/dashboard/articles`, and can reopen any existing `draft` or `changes_requested` article at `/dashboard/articles/[id]/edit`.
2. **Rich-Text Editor:** Supports H2–H4 headings, paragraphs, bold/italic, bulleted/numbered lists, blockquotes, links, tables, inline figures, references, category/subcategory selection, topic tags, and SEO fields. All HTML is sanitized against an explicit allowlist before storage and rendering.
3. **Autosave & Revisions:** Existing drafts autosave cleanly after edits (`4s` debounce) with status indicator updates (`Unsaved changes`, `Saving...`, `Saved at HH:MM IST`). Authors can inspect **Saved Revisions** and restore earlier snapshots while editable.
4. **Submitting & Corrections:**
   - Click **Submit for Review** when ready (`draft` → `submitted`).
   - If editors request changes (`changes_requested`), their exact correction note appears at the top of `/dashboard/articles/[id]/edit`. Update the draft and click **Resubmit for Review**.
   - Authors cannot self-approve, self-publish, or rate/review their own articles.

---

## 3. Cover & Inline Photo Uploads
- Supported formats: **PNG, JPEG, WebP** (server-validated by file magic bytes — renamed SVGs, HTML, and executables are rejected).
- Default limits (configurable by admin): **Max 5 MB per image**, **Max 10 images per article**, **Max 500 MB total author storage**.
- Attach captions, alt text, and sort order directly in the **Article Photo Manager** (`PATCH /api/articles/upload`).
- Images on drafts/editable articles can be deleted to free quota (`DELETE /api/articles/upload`); images on submitted/published articles are locked against accidental deletion.
