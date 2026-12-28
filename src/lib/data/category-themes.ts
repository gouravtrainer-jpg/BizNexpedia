import type { ComponentType } from "react";
import {
  Award,
  Building2,
  GraduationCap,
  Landmark,
  Stethoscope,
  UserCheck,
} from "lucide-react";

export type CategorySlugKey =
  | "individual"
  | "business"
  | "brand"
  | "organisation"
  | "institution"
  | "doctor";

export interface CategoryVisualTheme {
  slug: CategorySlugKey;
  code: string;
  identityLabel: string;
  coverGradient: string;
  coverGlow: string;
  pillClasses: string;
  iconBgClasses: string;
  activeTabClasses: string;
  accentBarClasses: string;
  Icon: ComponentType<{ className?: string }>;
}

const THEMES: Record<CategorySlugKey, CategoryVisualTheme> = {
  individual: {
    slug: "individual",
    code: "IND",
    identityLabel: "Personal Professional",
    coverGradient: "from-navy-900 via-royal-900 to-navy-800",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(59,110,246,0.42),transparent_62%)]",
    pillClasses: "border-royal-200/90 bg-royal-50/95 text-royal-800",
    iconBgClasses: "bg-royal-50 text-royal-700 border-royal-100",
    activeTabClasses: "border-royal-600 bg-royal-600 text-white shadow-sm",
    accentBarClasses: "from-royal-500 to-sky-400",
    Icon: UserCheck,
  },
  business: {
    slug: "business",
    code: "BIZ",
    identityLabel: "Corporate & Enterprise",
    coverGradient: "from-navy-900 via-navy-800 to-slate-800",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(210,171,57,0.30),transparent_60%)]",
    pillClasses: "border-navy-200 bg-white/95 text-navy-900",
    iconBgClasses: "bg-navy-50 text-navy-800 border-navy-100",
    activeTabClasses: "border-navy-900 bg-navy-900 text-white shadow-sm",
    accentBarClasses: "from-navy-800 to-gold-500",
    Icon: Building2,
  },
  brand: {
    slug: "brand",
    code: "BRD",
    identityLabel: "Brand & Creative",
    coverGradient: "from-slate-900 via-navy-900 to-amber-950",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(245,158,11,0.36),transparent_60%)]",
    pillClasses: "border-amber-200 bg-amber-50/95 text-amber-900",
    iconBgClasses: "bg-amber-50 text-amber-700 border-amber-200",
    activeTabClasses: "border-amber-700 bg-amber-700 text-white shadow-sm",
    accentBarClasses: "from-amber-500 to-gold-400",
    Icon: Award,
  },
  organisation: {
    slug: "organisation",
    code: "ORG",
    identityLabel: "Organisation & Civic",
    coverGradient: "from-slate-900 via-teal-950 to-navy-900",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(20,184,166,0.36),transparent_60%)]",
    pillClasses: "border-teal-200 bg-teal-50/95 text-teal-900",
    iconBgClasses: "bg-teal-50 text-teal-700 border-teal-200",
    activeTabClasses: "border-teal-700 bg-teal-700 text-white shadow-sm",
    accentBarClasses: "from-teal-600 to-emerald-400",
    Icon: Landmark,
  },
  institution: {
    slug: "institution",
    code: "INS",
    identityLabel: "Academic & Campus",
    coverGradient: "from-indigo-950 via-navy-900 to-slate-900",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(99,102,241,0.40),transparent_60%)]",
    pillClasses: "border-indigo-200 bg-indigo-50/95 text-indigo-900",
    iconBgClasses: "bg-indigo-50 text-indigo-700 border-indigo-200",
    activeTabClasses: "border-indigo-700 bg-indigo-700 text-white shadow-sm",
    accentBarClasses: "from-indigo-600 to-royal-500",
    Icon: GraduationCap,
  },
  doctor: {
    slug: "doctor",
    code: "DOC",
    identityLabel: "Healthcare & Medical",
    coverGradient: "from-sky-950 via-navy-900 to-emerald-950",
    coverGlow:
      "bg-[radial-gradient(circle_at_top_right,rgba(14,165,233,0.38),transparent_60%)]",
    pillClasses: "border-sky-200 bg-sky-50/95 text-sky-900",
    iconBgClasses: "bg-sky-50 text-sky-700 border-sky-200",
    activeTabClasses: "border-sky-700 bg-sky-700 text-white shadow-sm",
    accentBarClasses: "from-sky-600 to-emerald-500",
    Icon: Stethoscope,
  },
};

export function getCategoryVisualTheme(slug?: string | null): CategoryVisualTheme {
  if (slug && slug in THEMES) {
    return THEMES[slug as CategorySlugKey];
  }
  return THEMES.business;
}
