import { z } from "zod";

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128)
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[0-9]/, "Include at least one number"),
  phoneCountryCode: z.string().trim().regex(/^\+[0-9]{1,4}$/, "Invalid country code").default("+91"),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9\-\s]{6,15}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
  accountType: z.enum(["individual", "business"]).optional(),
  redirectTo: z.string().trim().max(240).optional(),
});

export const registerFormSchema = registerSchema
  .extend({
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  token: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ""))
    .refine((v) => /^[0-9]{6,8}$/.test(v), {
      message: "Enter the 6 to 8 digit verification code sent to your email.",
    }),
  type: z.enum(["signup", "recovery"]).default("signup"),
  redirectTo: z.string().trim().max(240).optional(),
});

export const resendOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  redirectTo: z.string().trim().max(240).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128)
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

const safeUrlField = z
  .string()
  .trim()
  .max(300)
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val.startsWith("http") ? val : `https://${val}`);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http(s) URL" }
  )
  .optional()
  .or(z.literal(""));

const whatsappField = z
  .string()
  .trim()
  .max(220)
  .refine(
    (val) => {
      if (!val) return true;
      if (/^\+?[0-9\-\s]{6,20}$/.test(val)) return true;
      try {
        const parsed = new URL(val.startsWith("http") ? val : `https://${val}`);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid WhatsApp number or wa.me / https URL" }
  )
  .optional()
  .or(z.literal(""));

export const profileUpsertSchema = z.object({
  categoryId: z.string().uuid("Valid category is required"),
  displayName: z.string().trim().min(2, "Name must be at least 2 characters").max(160),
  tagline: z.string().trim().max(220).default(""),
  overview: z.string().trim().max(1500).default(""),
  description: z.string().trim().max(15000).default(""),
  primaryIndustryOrRole: z.string().trim().max(140).default(""),
  establishedYear: z
    .union([z.number().int().min(1000).max(2100), z.null(), z.literal("")])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  addressLine1: z.string().trim().max(200).default(""),
  addressLine2: z.string().trim().max(200).default(""),
  city: z.string().trim().max(100).default(""),
  district: z.string().trim().max(100).default(""),
  state: z.string().trim().max(100).default(""),
  pinCode: z
    .string()
    .trim()
    .regex(/^([1-9][0-9]{5}|[A-Za-z0-9\-\s]{3,12})?$/, "Invalid PIN / Postal code")
    .default(""),
  country: z.string().trim().min(2).max(80).default("India"),
  publicEmail: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  publicPhoneCountryCode: z.string().trim().regex(/^\+[0-9]{1,4}$/).default("+91"),
  publicPhone: z
    .string()
    .trim()
    .regex(/^[0-9\-\s]{6,15}$/, "Invalid phone number")
    .optional()
    .or(z.literal("")),
  websiteUrl: safeUrlField,
  socialLinks: z
    .object({
      linkedin: safeUrlField,
      x: safeUrlField,
      instagram: safeUrlField,
      youtube: safeUrlField,
      facebook: safeUrlField,
      whatsapp: whatsappField,
      google_maps: safeUrlField,
    })
    .default({}),
  logoUrl: safeUrlField,
  coverUrl: safeUrlField,
  slug: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9-]*$/, "URL slug may contain only lowercase letters, numbers, and hyphens")
    .optional(),
  seoTitle: z.string().trim().max(120).default(""),
  seoDescription: z.string().trim().max(240).default(""),
  fieldValues: z.record(z.string(), z.unknown()).default({}),
  sections: z
    .array(
      z.object({
        id: z.string().optional(),
        section_type: z.string().trim().min(1).max(60).default("custom"),
        title: z.string().trim().min(1).max(120),
        content: z.string().trim().max(8000),
        metadata_json: z.record(z.string(), z.unknown()).optional().default({}),
        sort_order: z.number().int().min(0).default(0),
        is_visible: z.boolean().default(true),
      })
    )
    .default([]),
});

export const adminEditorialActionSchema = z.object({
  action: z.enum([
    "start_review",
    "approve",
    "reject",
    "request_changes",
    "publish",
    "unpublish",
    "suspend",
    "archive",
    "restore",
    "toggle_featured",
  ]),
  note: z.string().trim().max(2000).optional(),
  fieldKey: z.string().trim().max(100).optional(),
  isFeatured: z.boolean().optional(),
  featuredRank: z.number().int().min(1).max(999).nullable().optional(),
});

export const profileEditRequestCreateSchema = z.object({
  requestReason: z
    .string()
    .trim()
    .min(5, "Please explain why you need to edit this approved profile (min 5 characters).")
    .max(1000),
  requestedChanges: z.string().trim().max(2000).optional().default(""),
});

export const adminProfileEditRequestActionSchema = z.object({
  action: z.enum([
    "approve_request",
    "reject_request",
    "start_reapproval_review",
    "approve_changes",
    "request_more_changes",
    "reject_changes",
  ]),
  reason: z.string().trim().max(2000).optional().default(""),
  fieldKey: z.string().trim().max(100).optional().default(""),
});

export const verificationSubmitSchema = z.object({
  profileId: z.string().uuid(),
  applicantStatement: z.string().trim().min(20, "Provide at least 20 characters explaining your verification evidence").max(3000),
  officialRegistrationNumber: z.string().trim().max(120).optional().default(""),
  documents: z
    .array(
      z.object({
        documentType: z.string().trim().min(2).max(80),
        storagePath: z.string().trim().min(5).max(500),
        fileName: z.string().trim().min(1).max(200),
        mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
        fileSizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
      })
    )
    .min(1, "Attach at least one supporting verification document"),
});

export const adminVerificationActionSchema = z.object({
  decision: z.enum(["verified", "rejected", "more_info_required"]),
  reviewerNotes: z.string().trim().max(2000).default(""),
  moreInfoRequest: z.string().trim().max(2000).default(""),
});

export const paymentCreateOrderSchema = z.object({
  profileId: z.string().uuid(),
});

export const paymentVerifySchema = z.object({
  profileId: z.string().uuid(),
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(10),
});

export const subscriptionOrderSchema = z.object({
  accountType: z.enum(["individual", "business"]).optional(),
  profileId: z.string().uuid().optional(),
});

export const paymentFailureSchema = z.object({
  scope: z.enum(["profile", "account"]).default("account"),
  orderId: z.string().trim().min(5).max(120),
  paymentId: z.string().trim().max(120).optional(),
  reason: z.string().trim().max(500).optional().default("Payment failed or was declined"),
});

export const subscriptionRequestCreateSchema = z.object({
  accountType: z.enum(["individual", "business"]).optional(),
  paymentMethod: z.string().trim().min(2).max(80).optional().default("Assisted / Offline Payment"),
  transactionReference: z.string().trim().max(120).optional().default(""),
  paymentAmountRupees: z
    .union([z.number().min(0).max(500000), z.null(), z.literal("")])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  paymentDate: z
    .union([
      z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid payment date (YYYY-MM-DD)."),
      z.literal(""),
      z.null(),
    ])
    .optional()
    .transform((v) => (!v ? null : v)),
  proofStoragePath: z.string().trim().max(400).optional().default(""),
  note: z.string().trim().max(600).optional().default(""),
});

export const adminManualPaymentInstructionsSchema = z.object({
  mode: z.literal("manual_payment_instructions"),
  enabled: z.boolean().default(true),
  beneficiaryName: z.string().trim().max(160).optional().default(""),
  upiId: z.string().trim().max(160).optional().default(""),
  bankName: z.string().trim().max(160).optional().default(""),
  accountNumber: z.string().trim().max(64).optional().default(""),
  ifscCode: z.string().trim().max(24).optional().default(""),
  instructionsNote: z.string().trim().max(1200).optional().default(""),
  supportContact: z.string().trim().max(200).optional().default(""),
});

export const adminSubscriptionRequestActionSchema = z.object({
  decision: z.enum(["under_review", "more_info_required", "approved", "rejected"]),
  reason: z
    .string()
    .trim()
    .min(4, "Provide a brief administrative reason for this decision.")
    .max(600),
  internalNotes: z.string().trim().max(600).optional().default(""),
});

export const adminPaymentGatewayConfigSchema = z.object({
  mode: z.literal("payment_gateway_config"),
  manualEnabled: z.boolean(),
  razorpayEnabled: z.boolean(),
  taxPercent: z.number().min(0).max(28).default(0),
});

export const adminPaymentRefundSchema = z.object({
  scope: z.enum(["profile", "account"]),
  paymentId: z.string().uuid(),
  amountPaise: z.number().int().positive().max(50_000_000).optional(),
  reason: z
    .string()
    .trim()
    .min(5, "Provide a mandatory refund reason (min 5 characters).")
    .max(500),
});

export const adminSubscriptionConfigUpdateSchema = z.object({
  individualPremiumRupees: z.number().min(0).max(500000),
  businessPremiumRupees: z.number().min(0).max(500000),
  validityDays: z.number().int().min(1).max(3650),
  gracePeriodDays: z.number().int().min(0).max(90).optional().default(0),
  individualFreeMaxGallery: z.number().int().min(0).max(20).optional().default(0),
  individualPremiumMaxGallery: z.number().int().min(0).max(50).optional().default(10),
  businessFreeMaxGallery: z.number().int().min(0).max(20).optional().default(0),
  businessPremiumMaxGallery: z.number().int().min(0).max(50).optional().default(10),
  maxImagesPerArticle: z.number().int().min(1).max(50).optional().default(10),
  maxImageSizeMb: z.number().int().min(1).max(20).optional().default(5),
  maxPremiumStorageMb: z.number().int().min(10).max(5000).optional().default(500),
});

export const adminUserSubscriptionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("activate"),
    activationMethod: z.enum(["offline_payment", "complimentary", "manual_other"]),
    startDate: z.string().trim().max(40).optional(),
    validityDays: z.number().int().min(1).max(3650).default(365),
    reason: z.string().trim().min(4, "Provide an activation reason or note.").max(600),
    paymentAmountRupees: z.number().min(0).max(500000).optional(),
    transactionRef: z.string().trim().max(120).optional(),
    paymentDate: z.string().trim().max(40).optional(),
  }),
  z.object({
    action: z.literal("extend"),
    extensionDays: z.number().int().min(1).max(3650),
    reason: z.string().trim().min(4, "Provide a reason for extending this subscription.").max(600),
  }),
  z.object({
    action: z.literal("revoke"),
    reason: z.string().trim().min(5, "Provide a mandatory revocation reason (min 5 chars).").max(600),
    confirmed: z.literal(true),
  }),
]);

export const brandRegistrationItemSchema = z.object({
  id: z.string().uuid().optional(),
  registration_group: z.enum(["main", "additional"]),
  registration_type: z.enum([
    "gst",
    "udyam",
    "gomasta",
    "startup_india",
    "trademark",
    "fssai",
    "iso",
    "cin",
    "llpin",
    "iec",
    "bis",
    "nsic",
    "gem",
    "rera",
    "drug_license",
    "pollution_control",
    "other",
  ]),
  registration_name: z.string().max(160).optional().default(""),
  registration_number: z.string().max(120).optional().default(""),
  registration_year: z.union([z.number(), z.string()]).nullable().optional(),
  issuing_authority: z.string().max(180).nullable().optional().default(""),
  valid_from: z.string().max(20).nullable().optional().default(""),
  valid_until: z.string().max(20).nullable().optional().default(""),
  supporting_document_bucket: z.string().max(80).nullable().optional().default("verification-documents"),
  supporting_document_path: z.string().max(400).nullable().optional().default(""),
  supporting_document_name: z.string().max(220).nullable().optional().default(""),
  supporting_document_mime: z.string().max(80).nullable().optional().default(""),
  supporting_document_size_bytes: z.number().int().min(0).max(10_485_760).nullable().optional().default(0),
  additional_information: z.string().max(1200).nullable().optional().default(""),
});

export const brandRegistrationsSyncSchema = z.object({
  registrations: z.array(brandRegistrationItemSchema).max(100),
});

export const brandRegistrationAdminDecisionSchema = z.object({
  decision: z.enum(["verified", "rejected", "more_info_required", "pending"]),
  verificationNotes: z.string().trim().max(1000).optional().default(""),
  correctionNote: z.string().trim().max(1000).optional().default(""),
});
