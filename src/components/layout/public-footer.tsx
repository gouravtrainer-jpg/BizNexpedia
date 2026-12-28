import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  Compass,
  FileText,
  Globe,
  Headset,
  Mail,
} from "lucide-react";

const EXPLORE_LINKS = [
  { label: "Articles", href: "/articles" },
  { label: "Services", href: "/services" },
  { label: "Pricing", href: "/pricing" },
  { label: "Individuals", href: "/categories/individual" },
  { label: "Businesses", href: "/categories/business" },
] as const;

const SUPPORT_LINKS = [
  { label: "Contact Us", href: "/contact" },
  { label: "About Us", href: "/about" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms & Conditions", href: "/terms" },
] as const;

const POLICY_LINKS = [
  { label: "Refund Policy", href: "/refund-policy" },
  { label: "Cancellation Policy", href: "/cancellation-policy" },
  { label: "Disclaimer", href: "/disclaimer" },
] as const;

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 3A2 2 0 0 1 21 5v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
    </svg>
  );
}

function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M21.582 6.186a2.506 2.506 0 0 0-1.768-1.768C18.254 4 12 4 12 4s-6.254 0-7.814.418A2.506 2.506 0 0 0 2.418 6.186C2 7.746 2 12 2 12s0 4.254.418 5.814a2.506 2.506 0 0 0 1.768 1.768C5.746 20 12 20 12 20s6.254 0 7.814-.418a2.506 2.506 0 0 0 1.768-1.768C22 16.254 22 12 22 12s0-4.254-.418-5.814ZM10 15.464V8.536L16 12l-6 3.464Z" />
    </svg>
  );
}

export function PublicFooter() {
  const supportEmail = process.env.SUPPORT_EMAIL || "hello@biznexpedia.com";
  const currentYear = new Date().getFullYear();

  const websiteHref = process.env.NEXT_PUBLIC_SOCIAL_WEBSITE_URL || "/";
  const linkedinHref =
    process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN_URL || "https://www.linkedin.com";
  const youtubeHref =
    process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE_URL || "https://www.youtube.com";

  return (
    <footer className="relative overflow-hidden border-t border-gold-400/30 bg-[#040e23] text-slate-300">
      {/* Layered deep-navy radial lighting & curved decorative contour lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(23,58,99,0.55),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(210,171,57,0.09),transparent_50%)]"
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 360"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-30"
      >
        <path
          d="M-60 90 C 260 190, 520 -40, 880 70 C 1180 160, 1340 40, 1520 110"
          stroke="url(#footerGoldWaveTop)"
          strokeWidth="1.2"
        />
        <path
          d="M-80 120 C 240 220, 540 -10, 900 100 C 1190 190, 1350 70, 1520 140"
          stroke="url(#footerGoldWaveTop)"
          strokeWidth="0.7"
          strokeOpacity="0.65"
        />
        <path
          d="M-40 300 C 260 220, 620 360, 980 280 C 1220 225, 1360 295, 1500 240"
          stroke="url(#footerGoldWaveBottom)"
          strokeWidth="1.1"
        />
        <defs>
          <linearGradient id="footerGoldWaveTop" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.2" />
            <stop offset="55%" stopColor="#DEC062" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#C59B27" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="footerGoldWaveBottom" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C59B27" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#DEC062" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#3B6EF6" stopOpacity="0.25" />
          </linearGradient>
        </defs>
      </svg>

      {/* Main Footer Content */}
      <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12 lg:items-start lg:gap-12">
          {/* Column 1: BizNexpedia Branding */}
          <div className="flex flex-col items-center text-center md:col-span-5 md:items-start md:text-left lg:col-span-5">
            <Link href="/" className="group inline-flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-400/40 bg-navy-800/90 text-gold-300 shadow-[0_0_20px_rgba(210,171,57,0.18)] transition-transform duration-300 group-hover:scale-105">
                <BookOpen className="h-6 w-6 stroke-[2]" aria-hidden="true" />
              </span>
              <span className="font-serif text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                Biz<span className="text-gold-300">Nexpedia</span>
              </span>
            </Link>

            <p className="mt-4 text-sm font-semibold tracking-wide text-white sm:text-[15px]">
              Knowledge. Discovery. Opportunity.
            </p>

            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300/90">
              Empowering individuals and businesses through knowledge, visibility and
              opportunity.
            </p>

            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold-400/50 bg-gold-400/15 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-gold-200 shadow-[0_0_20px_rgba(210,171,57,0.16)]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-300" aria-hidden="true" />
              <span>
                Product By{" "}
                <strong className="font-bold text-gold-300">
                  Shridha Brandlift Technologies
                </strong>
              </span>
            </div>

            <div
              aria-hidden="true"
              className="mt-6 h-[1.5px] w-full max-w-[240px] rounded-full bg-gradient-to-r from-gold-400/80 via-gold-300/40 to-transparent"
            />

            <div
              aria-label="BizNexpedia Social and Web Links"
              className="mt-5 flex flex-wrap items-center justify-center gap-3 md:justify-start"
            >
              <Link
                href={websiteHref}
                aria-label="BizNexpedia Website"
                title="BizNexpedia Website"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gold-400/25 bg-[#0e2042] text-slate-200 transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-300 hover:bg-gold-400/15 hover:text-gold-300"
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
              </Link>

              <a
                href={linkedinHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="BizNexpedia on LinkedIn"
                title="LinkedIn"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gold-400/25 bg-[#0e2042] text-slate-200 transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-300 hover:bg-gold-400/15 hover:text-gold-300"
              >
                <LinkedInIcon className="h-4 w-4" />
              </a>

              <a
                href={youtubeHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="BizNexpedia on YouTube"
                title="YouTube"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gold-400/25 bg-[#0e2042] text-slate-200 transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-300 hover:bg-gold-400/15 hover:text-gold-300"
              >
                <YouTubeIcon className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* Column 2: Website Navigation (Explore, Support & Policies) */}
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 md:col-span-7 lg:col-span-7">
            <nav
              aria-label="Footer Navigation"
              className="grid grid-cols-2 gap-8 sm:col-span-2 sm:gap-10"
            >
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold tracking-wide text-white">
                  <Compass className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                  <span>Explore</span>
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm">
                  {EXPLORE_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="group inline-flex items-center gap-2 text-slate-200 transition-colors duration-200 hover:text-gold-300"
                      >
                        <ChevronRight
                          className="h-3.5 w-3.5 shrink-0 text-gold-400 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold tracking-wide text-white">
                  <Headset className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                  <span>Support</span>
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm">
                  {SUPPORT_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="group inline-flex items-center gap-2 text-slate-200 transition-colors duration-200 hover:text-gold-300"
                      >
                        <ChevronRight
                          className="h-3.5 w-3.5 shrink-0 text-gold-400 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </nav>

            <div aria-label="Policies and Compliance">
              <h3 className="flex items-center gap-2 text-sm font-bold tracking-wide text-white">
                <FileText className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                <span>Policies</span>
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {POLICY_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="group inline-flex items-center gap-2 text-slate-200 transition-colors duration-200 hover:text-gold-300"
                    >
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-gold-400 transition-transform duration-200 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="mt-4 border-t border-slate-700/60 pt-3">
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex items-center gap-1.5 break-all text-xs font-medium text-gold-300 transition-colors hover:text-gold-200 hover:underline"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{supportEmail}</span>
                </a>
                <p className="mt-1 text-[11px] text-slate-400">
                  Mon–Sat · 10:00 AM–6:30 PM IST
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Copyright Bar */}
      <div className="relative z-10 border-t border-gold-400/55 bg-[#030a18]/85">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 text-center sm:px-6 lg:flex-row lg:px-8 lg:text-left">
          <div className="flex items-center gap-2 text-xs text-slate-300 sm:text-[13px]">
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-400/60 text-[10px] font-semibold text-slate-200"
            >
              C
            </span>
            <span>© {currentYear} BizNexpedia. All rights reserved.</span>
          </div>

          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-slate-600/60 lg:inline-block"
          />

          <p className="text-xs font-medium text-gold-300 sm:text-[13px]">
            Designed &amp; Developed with{" "}
            <span aria-label="love" className="text-red-500">
              ❤️
            </span>{" "}
            by{" "}
            <span className="font-bold tracking-wide text-white underline decoration-gold-400/60 underline-offset-4">
              Vaibhav Gadhave
            </span>
          </p>

          <div
            aria-hidden="true"
            className="hidden items-center gap-4 lg:flex"
          >
            <span className="h-4 w-px bg-slate-600/60" />
            <span className="h-[2px] w-28 rounded-full bg-gradient-to-r from-gold-400/15 via-gold-400 to-gold-300/75" />
          </div>
        </div>
      </div>
    </footer>
  );
}
