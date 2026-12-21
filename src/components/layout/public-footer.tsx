import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200 bg-navy-900 text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="space-y-4 md:col-span-1">
            <BrandLogo variant="light" showTagline />
            <p className="text-sm leading-relaxed text-slate-400">
              India&apos;s curated professional knowledge encyclopedia for Individuals,
              Businesses, Brands, Organisations, and Institutions.
            </p>
            <p className="text-xs text-slate-400">
              Region: India (IST / Asia/Kolkata) · Currency: INR (₹)
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gold-400">
              Knowledge Categories
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link href="/categories/individual" className="hover:text-white">Individuals</Link></li>
              <li><Link href="/categories/business" className="hover:text-white">Businesses</Link></li>
              <li><Link href="/categories/brand" className="hover:text-white">Brands</Link></li>
              <li><Link href="/categories/organisation" className="hover:text-white">Organisations</Link></li>
              <li><Link href="/categories/institution" className="hover:text-white">Institutions</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gold-400">
              Platform & Contributors
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link href="/explore" className="hover:text-white">Search Encyclopedia</Link></li>
              <li><Link href="/articles" className="hover:text-white">Knowledge Articles</Link></li>
              <li><Link href="/services" className="hover:text-white">Platform Services</Link></li>
              <li><Link href="/pricing" className="hover:text-white">Plans &amp; Pricing (INR)</Link></li>
              <li><Link href="/auth/register" className="hover:text-white">Create Contributor Account</Link></li>
              <li><Link href="/dashboard" prefetch={false} className="hover:text-white">Contributor Portal</Link></li>
              <li><Link href="/about" className="hover:text-white">Editorial &amp; Verification Policy</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gold-400">
              Governance & Legal
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link href="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-white">Terms of Service</Link></li>
              <li><Link href="/contact" className="hover:text-white">Contact &amp; Support</Link></li>
              <li><Link href="/about#verification" className="hover:text-white">Independent Verification Standards</Link></li>
              <li><Link href="/sitemap.xml" className="hover:text-white">Sitemap</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-navy-700 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} BizNexpedia. All rights reserved.</p>
          <p>Editorial integrity first · Verification is independent of paid plans.</p>
        </div>
      </div>
    </footer>
  );
}
