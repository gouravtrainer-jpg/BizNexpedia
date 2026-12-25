import type { Category, CategorySlug } from "@/types/database";

export const DEFAULT_CATEGORIES: Omit<Category, "id">[] = [
  {
    slug: "individual",
    name: "Individuals",
    singular_name: "Individual",
    description:
      "Founders, executives, researchers, educators, artists, public figures, and domain specialists across India.",
    icon: "UserCheck",
    id_prefix: "IND",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 1,
    is_active: true,
  },
  {
    slug: "business",
    name: "Businesses",
    singular_name: "Business",
    description:
      "Startups, MSMEs, enterprises, consultancies, manufacturers, and service providers shaping India's economy.",
    icon: "Building2",
    id_prefix: "BIZ",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 2,
    is_active: true,
  },
  {
    slug: "brand",
    name: "Brands",
    singular_name: "Brand",
    description:
      "Consumer labels, D2C products, heritage houses, and digital-first brands trusted across markets.",
    icon: "Award",
    id_prefix: "BRD",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 3,
    is_active: true,
  },
  {
    slug: "organisation",
    name: "Organisations",
    singular_name: "Organisation",
    description:
      "NGOs, industry associations, chambers of commerce, foundations, trusts, and civic bodies.",
    icon: "Landmark",
    id_prefix: "ORG",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 4,
    is_active: true,
  },
  {
    slug: "institution",
    name: "Institutions",
    singular_name: "Institution",
    description:
      "Universities, colleges, research institutes, hospitals, think tanks, and centres of excellence.",
    icon: "GraduationCap",
    id_prefix: "INS",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 5,
    is_active: true,
  },
  {
    slug: "doctor",
    name: "Doctors & Medical Professionals",
    singular_name: "Doctor / Medical Professional",
    description:
      "Licensed physicians, surgeons, dentists, AYUSH practitioners, and medical specialists across India.",
    icon: "Stethoscope",
    id_prefix: "DOC",
    is_paid_required: false,
    default_plan_amount_paise: 0,
    validity_days: 365,
    sort_order: 6,
    is_active: true,
  },
];

export const SEARCH_SUGGESTIONS = [
  "FinTech Bengaluru",
  "Universities in Delhi",
  "Ayurvedic Brands",
  "Renewable Energy",
  "Chambers of Commerce",
  "MSME Manufacturers Pune",
] as const;

export function getCategoryMetaBySlug(slug: string): Omit<Category, "id"> | undefined {
  return DEFAULT_CATEGORIES.find((c) => c.slug === (slug as CategorySlug));
}
