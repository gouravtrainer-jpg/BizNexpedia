export type AppRole = "contributor" | "editor" | "admin" | "super_admin";
export type AccountType = "individual" | "business";
export type PlanTier = "free" | "premium";

export type EditorialStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "changes_requested"
  | "approved"
  | "rejected";

export type PublicationStatus =
  | "unpublished"
  | "published"
  | "suspended"
  | "archived";

export type PaymentStatus =
  | "not_required"
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

export type VerificationStatus =
  | "not_requested"
  | "pending"
  | "verified"
  | "rejected"
  | "more_info_required";

export type SubscriptionStatus =
  | "not_applicable"
  | "active"
  | "expiring"
  | "expired"
  | "cancelled";

export type ProfileEditRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "submitted"
  | "under_review"
  | "changes_requested"
  | "reapproved"
  | "reapproval_rejected";

export interface ProfileStagedSnapshot {
  profile: {
    category_id: string;
    display_name: string;
    tagline: string;
    overview: string;
    description: string;
    primary_industry_or_role: string;
    established_year: number | null;
    address_line1: string;
    address_line2: string;
    city: string;
    district: string;
    state: string;
    pin_code: string;
    country: string;
    public_email: string;
    public_phone_country_code: string;
    public_phone: string;
    website_url: string;
    social_links: Record<string, string>;
    logo_url: string;
    cover_url: string;
    seo_title: string;
    seo_description: string;
  };
  fieldValues: Record<string, unknown>;
  sections: Array<{
    id?: string;
    section_type: string;
    title: string;
    content: string;
    metadata_json?: Record<string, unknown>;
    sort_order: number;
    is_visible: boolean;
  }>;
  media: Array<{
    id: string;
    profile_id: string;
    media_type: "logo" | "cover" | "gallery";
    storage_bucket: string;
    storage_path: string;
    public_url: string;
    alt_text: string;
    sort_order: number;
    mime_type: string;
    file_size_bytes: number;
  }>;
}

export interface ProfileEditRequestRecord {
  id: string;
  profile_id: string;
  contributor_id: string;
  request_reason: string;
  requested_changes: string;
  status: ProfileEditRequestStatus;
  previous_approval_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string;
  approved_at: string | null;
  submitted_at: string | null;
  reapproved_by: string | null;
  reapproved_at: string | null;
  revision_id: string | null;
  staged_snapshot_json: ProfileStagedSnapshot | null;
  created_at: string;
  updated_at: string;
}

export type CategorySlug =
  | "individual"
  | "business"
  | "brand"
  | "organisation"
  | "institution"
  | "doctor"
  | "iac"
  | "wka";

export interface ProfileSubcategoryRecord {
  id: string;
  category_id: string;
  label: string;
  slug: string;
  status: "approved" | "pending" | "rejected";
  is_active: boolean;
  sort_order: number;
  requested_by_user_id: string | null;
  requested_profile_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IacFeaturedWorkEntry {
  title: string;
  description: string;
  imageUrl: string;
  link: string;
}

export interface IacAchievementEntry {
  title: string;
  organization: string;
  year: string;
  description: string;
  imageUrl: string;
  link: string;
}

export interface MediaPublicationEntry {
  title: string;
  publisher: string;
  year: string;
  imageUrl: string;
  link: string;
}

export interface IacProfessionalLinks {
  website?: string;
  instagram?: string;
  facebook?: string;
  linkedin?: string;
  youtubeChannel?: string;
  otherLink?: string;
}

export interface WkaAchievementEntry {
  title: string;
  competitionName: string;
  organization: string;
  year: string;
  rankOrResult: string;
  description: string;
  imageUrl: string;
  link: string;
}

export interface WkaTalentShowcaseEntry {
  title: string;
  description: string;
  imageUrl: string;
  link: string;
}

export type WkaGuardianRelationship = "Father" | "Mother" | "Legal Guardian" | "Other";

export type DoctorConsultationMode = "Online" | "Offline" | "Both";

export type DoctorCollaborationType =
  | "Guest Lecture"
  | "Podcast"
  | "Webinar"
  | "Health Camp"
  | "Conference"
  | "Other";

export interface DoctorPublicationEntry {
  name: string;
  link: string;
}

export type IndividualProfessionalCategory =
  | "Trainer"
  | "Teacher"
  | "Educator"
  | "Coach"
  | "Speaker"
  | "Consultant"
  | "Other";

export type IndividualEmploymentType =
  | "Full-time"
  | "Part-time"
  | "Freelance"
  | "Self-employed"
  | "Contract"
  | "Other";

export type IndividualWorkingMode = "Online" | "Offline" | "Both";

export type IndividualCollaborationType =
  | "Guest Lecture"
  | "Podcast"
  | "Webinar"
  | "Workshop"
  | "Corporate Training"
  | "Panel Discussion"
  | "Conference"
  | "Mentorship"
  | "Other";

export interface IndividualQualificationEntry {
  qualificationName: string;
  universityOrInstitute: string;
  completionYear: string;
}

export interface IndividualExperienceEntry {
  organizationName: string;
  designation: string;
  startYear: string;
  endYear: string;
  currentlyWorking: boolean;
  rolesAndResponsibilities: string;
}

export interface IndividualBookEntry {
  name: string;
  link: string;
}

export interface IndividualProjectEntry {
  name: string;
  description: string;
  url: string;
}

export interface Category {
  id: string;
  slug: CategorySlug;
  name: string;
  singular_name: string;
  description: string;
  icon: string;
  id_prefix: string;
  is_paid_required: boolean;
  default_plan_amount_paise: number;
  validity_days: number;
  sort_order: number;
  is_active: boolean;
}

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "multiselect"
  | "url"
  | "email"
  | "phone"
  | "date"
  | "year"
  | "tags"
  | "boolean";

export interface CategoryField {
  id: string;
  category_id: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  placeholder: string | null;
  help_text: string | null;
  options_json: string[];
  validation_rules: Record<string, unknown>;
  is_required: boolean;
  is_searchable: boolean;
  is_public: boolean;
  section_group: string;
  sort_order: number;
}

export interface SocialLinks {
  linkedin?: string;
  x?: string;
  instagram?: string;
  youtube?: string;
  facebook?: string;
  whatsapp?: string;
  google_maps?: string;
}

export interface Profile {
  id: string;
  biznex_id: string;
  slug: string;
  owner_user_id: string;
  category_id: string;
  display_name: string;
  tagline: string;
  overview: string;
  description: string;
  primary_industry_or_role: string;
  established_year: number | null;
  address_line1: string;
  address_line2: string;
  city: string;
  district: string;
  state: string;
  pin_code: string;
  country: string;
  public_email: string;
  public_phone_country_code: string;
  public_phone: string;
  website_url: string;
  social_links: SocialLinks;
  logo_url: string;
  cover_url: string;
  editorial_status: EditorialStatus;
  publication_status: PublicationStatus;
  payment_status: PaymentStatus;
  verification_status: VerificationStatus;
  subscription_status: SubscriptionStatus;
  is_featured: boolean;
  featured_rank: number | null;
  published_at: string | null;
  published_by: string | null;
  rejected_reason: string | null;
  suspended_reason: string | null;
  view_count: number;
  contact_click_count: number;
  seo_title: string;
  seo_description: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileWithCategory extends Profile {
  category?: Category;
}

export type PublicProfileSummary = Pick<
  Profile,
  | "id"
  | "biznex_id"
  | "slug"
  | "category_id"
  | "display_name"
  | "tagline"
  | "overview"
  | "primary_industry_or_role"
  | "city"
  | "state"
  | "country"
  | "logo_url"
  | "cover_url"
  | "verification_status"
  | "is_featured"
  | "published_at"
  | "view_count"
> & {
  category?: Pick<Category, "id" | "slug" | "name" | "singular_name" | "icon" | "id_prefix">;
};

export interface PublicProfileReview {
  id: string;
  profile_id: string;
  rating: number;
  title: string;
  body: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  account_type?: AccountType;
  phone_country_code: string;
  phone_number: string | null;
  city: string | null;
  state: string | null;
  timezone: string;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AccountSubscriptionConfig {
  individual_premium_amount_paise: number;
  business_premium_amount_paise: number;
  validity_days: number;
  grace_period_days: number;
  individual_free_max_gallery_images: number;
  individual_premium_max_gallery_images: number;
  business_free_max_gallery_images: number;
  business_premium_max_gallery_images: number;
  max_images_per_article: number;
  max_image_size_bytes: number;
  max_premium_storage_bytes: number;
}

export type SubscriptionRequestStatus =
  | "pending"
  | "under_review"
  | "more_info_required"
  | "approved"
  | "rejected";

export type PaymentGatewayMode = "manual" | "razorpay" | "both";

export interface PaymentGatewayConfig {
  manual_enabled: boolean;
  razorpay_enabled: boolean;
  tax_percent: number;
}

export interface SubscriptionRequestRecord {
  id: string;
  user_id: string;
  user_email?: string;
  user_name?: string;
  requested_account_type: AccountType;
  requested_plan_code: "individual_premium_annual" | "business_premium_annual";
  status: SubscriptionRequestStatus;
  payment_method?: string;
  transaction_reference?: string;
  payment_amount_paise?: number | null;
  payment_date?: string | null;
  proof_storage_path?: string;
  user_note: string;
  admin_note: string;
  internal_notes?: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  granted_subscription_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ManualPaymentInstructions {
  enabled: boolean;
  beneficiary_name: string;
  upi_id: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  instructions_note: string;
  support_contact: string;
}

export interface ProfileFieldValue {
  id: string;
  profile_id: string;
  field_id: string;
  value_text: string | null;
  value_json: unknown;
}

export interface ProfileSection {
  id: string;
  profile_id: string;
  section_type: string;
  title: string;
  content: string;
  metadata_json: Record<string, unknown>;
  sort_order: number;
  is_visible: boolean;
}

export interface ProfileMedia {
  id: string;
  profile_id: string;
  media_type: "logo" | "cover" | "gallery";
  storage_bucket: string;
  storage_path: string;
  public_url: string;
  caption: string;
  alt_text: string;
  mime_type: string;
  file_size_bytes: number;
  sort_order: number;
  uploaded_by: string;
  created_at: string;
}

export interface CorrectionNote {
  id: string;
  submission_id: string | null;
  profile_id: string;
  author_id: string;
  field_key: string | null;
  note: string;
  is_resolved: boolean;
  resolved_at: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  profile_id: string;
  user_id: string;
  plan_code: string;
  amount_paise: number;
  currency: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_signature_verified: boolean;
  status: PaymentStatus;
  payment_method: string | null;
  failure_reason: string | null;
  refund_id: string | null;
  refund_amount_paise: number | null;
  refund_reason?: string | null;
  gateway_status?: string | null;
  receipt?: string | null;
  reconciliation_notes: string;
  reconciled_at?: string | null;
  refunded_at?: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface SubscriptionRecord {
  id: string;
  profile_id: string;
  user_id: string;
  payment_id: string | null;
  plan_name: string;
  status: SubscriptionStatus;
  starts_at: string;
  ends_at: string;
  auto_renew: boolean;
  last_reminder_sent_at: string | null;
  cancelled_at: string | null;
  expired_processed_at: string | null;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  profile_id: string | null;
  type: string;
  title: string;
  message: string;
  action_url: string;
  is_read: boolean;
  email_status: "not_configured" | "queued" | "sent" | "failed";
  created_at: string;
}

// =============================================================================
// Article & Knowledge Publishing Module Types
// =============================================================================

export type ArticleModerationStatus = "pending" | "approved" | "hidden" | "rejected";
export type AuthorAccountStatus =
  | "pending"
  | "approved"
  | "more_info_required"
  | "rejected"
  | "suspended";

export interface ArticleCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  parent_id?: string | null;
  is_featured?: boolean;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ArticleTag {
  id: string;
  slug: string;
  name: string;
}

export interface ArticleAuthorInfo {
  display_name: string;
  credentials: string;
  bio?: string;
  avatar_url: string;
  slug?: string;
}

export interface ArticleAuthorRecord {
  id: string;
  user_id: string;
  slug?: string | null;
  display_name: string;
  credentials: string;
  bio: string;
  avatar_url: string;
  is_approved_author: boolean;
  status?: AuthorAccountStatus;
  writing_interests?: string;
  areas_of_expertise?: string;
  portfolio_urls?: string[];
  admin_notes?: string;
  suspended_reason?: string | null;
  suspended_at?: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorApplicationRecord {
  id: string;
  user_id: string;
  full_name: string;
  writing_interests: string;
  areas_of_expertise: string;
  short_bio: string;
  portfolio_links: string[];
  status: "pending" | "more_info_required" | "approved" | "rejected";
  reviewer_id: string | null;
  reviewer_notes: string;
  more_info_request: string;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ArticleSubscriptionRecord {
  id: string;
  user_id: string;
  payment_id: string | null;
  plan_code: string;
  plan_name: string;
  status: SubscriptionStatus;
  storage_quota_bytes: number;
  max_images_per_article: number;
  max_image_size_bytes: number;
  starts_at: string;
  ends_at: string;
  last_reminder_sent_at: string | null;
  cancelled_at: string | null;
  expired_processed_at: string | null;
  created_at: string;
}

export interface ArticlePaymentRecord {
  id: string;
  user_id: string;
  plan_code: string;
  amount_paise: number;
  currency: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_signature_verified: boolean;
  status: PaymentStatus;
  payment_method: string | null;
  failure_reason: string | null;
  refund_id?: string | null;
  refund_amount_paise?: number | null;
  refund_reason?: string | null;
  gateway_status?: string | null;
  receipt?: string | null;
  reconciled_at?: string | null;
  refunded_at?: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface ArticleMediaRecord {
  id: string;
  article_id: string | null;
  uploaded_by: string;
  media_role: "cover" | "inline";
  storage_bucket: string;
  storage_path: string;
  public_url: string;
  alt_text: string;
  caption: string;
  sort_order: number;
  mime_type: string;
  file_size_bytes: number;
  is_deleted: boolean;
  created_at: string;
}

export interface ArticleMonetizationConfig {
  author_plan_enabled: boolean;
  author_plan_amount_paise: number;
  author_plan_validity_days: number;
  grace_period_days: number;
  max_images_per_article: number;
  max_image_size_bytes: number;
  max_author_storage_bytes: number;
  require_paid_for_author_uploads: boolean;
}

export interface ArticleReference {
  title: string;
  url?: string;
  publisher?: string;
}

export interface ArticleRecord {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  content_html: string;
  cover_image_url: string;
  og_image_url?: string;
  category_id: string | null;
  subcategory_id?: string | null;
  author_id: string;
  author_profile_id: string | null;
  references_json: ArticleReference[];
  estimated_reading_minutes: number;
  editorial_status: EditorialStatus;
  publication_status: PublicationStatus;
  is_featured: boolean;
  is_editors_pick?: boolean;
  featured_rank: number | null;
  scheduled_for?: string | null;
  is_scheduled?: boolean;
  last_editorial_action?: string;
  published_at: string | null;
  published_by: string | null;
  rejected_reason: string | null;
  editor_notes: string;
  view_count: number;
  rating_average: number;
  rating_count: number;
  review_count: number;
  comment_count: number;
  seo_title: string;
  seo_description: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  category?: ArticleCategory | null;
  tags?: ArticleTag[];
  author?: ArticleAuthorInfo | null;
}

export interface PublicArticleSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  cover_image_url: string;
  category_id: string | null;
  estimated_reading_minutes: number;
  is_featured: boolean;
  is_editors_pick?: boolean;
  featured_rank: number | null;
  published_at: string | null;
  updated_at: string;
  view_count: number;
  rating_average: number;
  rating_count: number;
  review_count: number;
  comment_count: number;
  category?: Pick<ArticleCategory, "id" | "slug" | "name"> | null;
  subcategory?: Pick<ArticleCategory, "id" | "slug" | "name"> | null;
  author?: ArticleAuthorInfo | null;
  tags?: ArticleTag[];
}

export interface PublicArticleDetail extends PublicArticleSummary {
  content_html: string;
  references_json: ArticleReference[];
  og_image_url?: string;
  seo_title: string;
  seo_description: string;
}

export interface PublicAuthorProfile {
  id: string;
  slug: string;
  display_name: string;
  credentials: string;
  bio: string;
  avatar_url: string;
  writing_interests: string;
  areas_of_expertise: string;
  portfolio_urls: string[];
  published_count: number;
  total_views: number;
}

export interface ArticleReviewDisplay {
  id: string;
  article_id: string;
  user_id: string;
  rating: number;
  title: string;
  body: string;
  status: ArticleModerationStatus;
  created_at: string;
  updated_at: string;
  reviewer_name: string;
  reviewer_avatar: string | null;
}

export interface ArticleCommentDisplay {
  id: string;
  article_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  status: ArticleModerationStatus;
  is_deleted: boolean;
  edited_at: string | null;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
}

export type BrandOwnershipType =
  | "Private Limited"
  | "Public Limited"
  | "Partnership"
  | "LLP"
  | "Sole Proprietorship"
  | "Family Owned"
  | "Government Owned"
  | "Non-Profit"
  | "Other";

export type BrandMarketPresence =
  | "Local"
  | "Regional"
  | "National"
  | "International"
  | "Global";

export interface BrandPersonEntry {
  name: string;
  role: string;
}

export interface BrandProductEntry {
  name: string;
  description: string;
  category: string;
}

export interface BrandServiceEntry {
  name: string;
  description: string;
}

export interface BrandLocationEntry {
  city: string;
  state: string;
  country: string;
}

export interface BrandAwardEntry {
  name: string;
  organization: string;
  year: string;
}

export interface BrandCertificationEntry {
  name: string;
  authority: string;
  year: string;
}

export interface BrandMilestoneEntry {
  title: string;
  description: string;
  year: string;
}

export interface BrandPartnershipEntry {
  name: string;
  description: string;
  website: string;
}

export interface BrandCsrInitiativeEntry {
  name: string;
  description: string;
  link: string;
}

export type BrandRegistrationGroup = "main" | "additional";

export type BrandMainRegistrationType =
  | "gst"
  | "udyam"
  | "gomasta"
  | "startup_india";

export type BrandAdditionalRegistrationType =
  | "trademark"
  | "fssai"
  | "iso"
  | "cin"
  | "llpin"
  | "iec"
  | "bis"
  | "nsic"
  | "gem"
  | "rera"
  | "drug_license"
  | "pollution_control"
  | "other";

export type BrandRegistrationType =
  | BrandMainRegistrationType
  | BrandAdditionalRegistrationType;

export type BrandRegistrationVerificationStatus =
  | "pending"
  | "verified"
  | "rejected"
  | "more_info_required";

export interface BrandRegistrationRecord {
  id: string;
  brand_profile_id: string;
  owner_user_id: string;
  registration_group: BrandRegistrationGroup;
  registration_type: BrandRegistrationType;
  registration_name: string;
  registration_number: string;
  registration_year: number | null;
  issuing_authority: string;
  valid_from: string | null;
  valid_until: string | null;
  supporting_document_bucket: string;
  supporting_document_path: string;
  supporting_document_name: string;
  supporting_document_mime: string;
  supporting_document_size_bytes: number;
  additional_information: string;
  verification_status: BrandRegistrationVerificationStatus;
  verification_notes: string;
  verified_by: string | null;
  verified_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PublicBrandRegistration {
  id: string;
  registration_group: BrandRegistrationGroup;
  registration_type: BrandRegistrationType;
  registration_name: string;
  registration_number: string;
  registration_year: number | null;
  issuing_authority: string;
  valid_from: string | null;
  valid_until: string | null;
  additional_information: string;
  verification_status: "verified" | "pending";
  verified_at: string | null;
  sort_order: number;
}
