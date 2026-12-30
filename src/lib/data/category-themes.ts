import type { ComponentType } from "react";
import {
  Award,
  Building2,
  GraduationCap,
  Landmark,
  Sparkles,
  Stethoscope,
  Trophy,
  UserCheck,
} from "lucide-react";

export type CategorySlugKey =
  | "individual"
  | "business"
  | "brand"
  | "organisation"
  | "institution"
  | "doctor"
  | "iac"
  | "wka";

export const DEFAULT_NAVY_BANNER_COLOR = "#102B59";
export const DEFAULT_NAVY_BANNER_GRADIENT =
  "linear-gradient(135deg, #102B59 0%, #173B70 55%, #0A1B36 100%)";

export interface CategoryVisualTheme {
  slug: CategorySlugKey;
  code: string;
  identityLabel: string;
  coverGradient: string;
  coverGlow: string;
  roleTextClasses: string;
  pillClasses: string;
  iconBgClasses: string;
  activeTabClasses: string;
  accentBarClasses: string;
  Icon: ComponentType<{ className?: string }>;
}

const UNIFIED_NAVY_COVER_CLASSES = "from-[#102B59] via-[#173B70] to-[#0A1B36]";
const UNIFIED_NAVY_GLOW_CLASSES =
  "bg-[radial-gradient(ellipse_at_top_right,rgba(59,110,246,0.18),transparent_60%)]";

const THEMES: Record<CategorySlugKey, CategoryVisualTheme> = {
  individual: {
    slug: "individual",
    code: "IND",
    identityLabel: "Personal Professional",
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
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
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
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
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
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
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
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
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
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
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
    pillClasses: "border-sky-200/90 bg-white/95 text-sky-900",
    iconBgClasses: "bg-sky-50 text-sky-700 border-sky-200",
    activeTabClasses: "border-sky-700 bg-sky-700 text-white shadow-sm",
    accentBarClasses: "from-sky-500 via-cyan-400 to-emerald-500",
    Icon: Stethoscope,
  },
  iac: {
    slug: "iac",
    code: "IAC",
    identityLabel: "Creators, Artists & Public Figures",
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-royal-700",
    pillClasses: "border-[#D4AF37]/60 bg-white/95 text-[#6D4C1B]",
    iconBgClasses: "bg-amber-50 text-[#845E18] border-[#D4AF37]/40",
    activeTabClasses: "border-[#102B59] bg-[#102B59] text-white shadow-sm",
    accentBarClasses: "from-[#D4AF37] via-amber-400 to-royal-600",
    Icon: Sparkles,
  },
  wka: {
    slug: "wka",
    code: "WKA",
    identityLabel: "Wonder Kids & Young Achievers",
    coverGradient: UNIFIED_NAVY_COVER_CLASSES,
    coverGlow: UNIFIED_NAVY_GLOW_CLASSES,
    roleTextClasses: "text-emerald-700",
    pillClasses: "border-emerald-200/90 bg-white/95 text-emerald-900",
    iconBgClasses: "bg-emerald-50 text-emerald-700 border-emerald-200",
    activeTabClasses: "border-emerald-700 bg-emerald-700 text-white shadow-sm",
    accentBarClasses: "from-emerald-500 via-[#D4AF37] to-sky-500",
    Icon: Trophy,
  },
};

export function getCategoryVisualTheme(slug?: string | null): CategoryVisualTheme {
  if (slug && slug in THEMES) {
    return THEMES[slug as CategorySlugKey];
  }
  return THEMES.business;
}
