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

export type CoverPatternKind = "dots" | "grid" | "waves" | "rings" | "arches" | "pulse";

export interface CategoryVisualTheme {
  slug: CategorySlugKey;
  code: string;
  identityLabel: string;
  coverGradient: string;
  coverGlow: string;
  coverSecondaryGlow: string;
  patternKind: CoverPatternKind;
  roleTextClasses: string;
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
    coverGradient: "from-[#0E2447] via-[#1D4ED8] to-[#2563EB]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(147,197,253,0.45),transparent_62%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(15,23,42,0.55),transparent_58%)]",
    patternKind: "dots",
    roleTextClasses: "text-royal-700",
    pillClasses: "border-royal-200/90 bg-white/95 text-royal-800",
    iconBgClasses: "bg-royal-50 text-royal-700 border-royal-100",
    activeTabClasses: "border-royal-600 bg-royal-600 text-white shadow-sm",
    accentBarClasses: "from-royal-600 via-sky-400 to-royal-500",
    Icon: UserCheck,
  },
  business: {
    slug: "business",
    code: "BIZ",
    identityLabel: "Corporate & Enterprise",
    coverGradient: "from-[#08162B] via-[#11315B] to-[#1D4E89]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(222,192,98,0.34),transparent_60%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(59,110,246,0.28),transparent_60%)]",
    patternKind: "grid",
    roleTextClasses: "text-navy-700",
    pillClasses: "border-slate-200/90 bg-white/95 text-navy-900",
    iconBgClasses: "bg-navy-50 text-navy-800 border-navy-100",
    activeTabClasses: "border-navy-900 bg-navy-900 text-white shadow-sm",
    accentBarClasses: "from-navy-900 via-gold-400 to-navy-700",
    Icon: Building2,
  },
  brand: {
    slug: "brand",
    code: "BRD",
    identityLabel: "Brand & Creative",
    coverGradient: "from-[#28132B] via-[#6D2849] to-[#B45309]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(251,191,36,0.42),transparent_60%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(236,72,153,0.22),transparent_58%)]",
    patternKind: "waves",
    roleTextClasses: "text-amber-800",
    pillClasses: "border-amber-200/90 bg-white/95 text-amber-900",
    iconBgClasses: "bg-amber-50 text-amber-700 border-amber-200",
    activeTabClasses: "border-amber-700 bg-amber-700 text-white shadow-sm",
    accentBarClasses: "from-amber-500 via-gold-400 to-rose-600",
    Icon: Award,
  },
  organisation: {
    slug: "organisation",
    code: "ORG",
    identityLabel: "Organisation & Civic",
    coverGradient: "from-[#0B2A36] via-[#0F766E] to-[#0E7490]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(94,234,212,0.34),transparent_62%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(11,31,58,0.45),transparent_58%)]",
    patternKind: "rings",
    roleTextClasses: "text-teal-700",
    pillClasses: "border-teal-200/90 bg-white/95 text-teal-900",
    iconBgClasses: "bg-teal-50 text-teal-700 border-teal-200",
    activeTabClasses: "border-teal-700 bg-teal-700 text-white shadow-sm",
    accentBarClasses: "from-teal-600 via-emerald-400 to-cyan-600",
    Icon: Landmark,
  },
  institution: {
    slug: "institution",
    code: "INS",
    identityLabel: "Academic & Campus",
    coverGradient: "from-[#1A1B4B] via-[#3730A3] to-[#4338CA]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(165,180,252,0.40),transparent_60%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(210,171,57,0.20),transparent_58%)]",
    patternKind: "arches",
    roleTextClasses: "text-indigo-700",
    pillClasses: "border-indigo-200/90 bg-white/95 text-indigo-900",
    iconBgClasses: "bg-indigo-50 text-indigo-700 border-indigo-200",
    activeTabClasses: "border-indigo-700 bg-indigo-700 text-white shadow-sm",
    accentBarClasses: "from-indigo-600 via-royal-500 to-gold-400",
    Icon: GraduationCap,
  },
  doctor: {
    slug: "doctor",
    code: "DOC",
    identityLabel: "Healthcare & Medical",
    coverGradient: "from-[#0A3547] via-[#0284C7] to-[#0D9488]",
    coverGlow:
      "bg-[radial-gradient(ellipse_at_top_right,rgba(125,211,252,0.42),transparent_62%)]",
    coverSecondaryGlow:
      "bg-[radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.28),transparent_58%)]",
    patternKind: "pulse",
    roleTextClasses: "text-sky-700",
    pillClasses: "border-sky-200/90 bg-white/95 text-sky-900",
    iconBgClasses: "bg-sky-50 text-sky-700 border-sky-200",
    activeTabClasses: "border-sky-700 bg-sky-700 text-white shadow-sm",
    accentBarClasses: "from-sky-500 via-cyan-400 to-emerald-500",
    Icon: Stethoscope,
  },
};

export function getCategoryVisualTheme(slug?: string | null): CategoryVisualTheme {
  if (slug && slug in THEMES) {
    return THEMES[slug as CategorySlugKey];
  }
  return THEMES.business;
}
