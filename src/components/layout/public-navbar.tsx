"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, Search, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import {
  UserAvatarMenu,
  type NavbarUserSummary,
} from "@/components/layout/user-avatar-menu";
import { Button } from "@/components/ui/button";

const NAV_LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/articles", label: "Articles" },
  { href: "/services", label: "Services" },
  { href: "/pricing", label: "Pricing" },
  { href: "/categories/individual", label: "Individuals" },
  { href: "/categories/business", label: "Businesses" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar({
  isAuthenticated = false,
  isStaff = false,
  user = null,
}: {
  isAuthenticated?: boolean;
  isStaff?: boolean;
  user?: NavbarUserSummary | null;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <BrandLogo />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-800"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/explore">
              <Search className="h-4 w-4" />
              Search
            </Link>
          </Button>
          {isStaff && (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin" prefetch={false}>
                <ShieldCheck className="h-4 w-4 text-gold-600" />
                Admin
              </Link>
            </Button>
          )}
          {isAuthenticated && user ? (
            <UserAvatarMenu user={user} />
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/auth/login">Login</Link>
              </Button>
              <Button asChild variant="royal" size="sm">
                <Link href="/auth/register">Register</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          {isAuthenticated && user && <UserAvatarMenu user={user} />}
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-md p-2 text-navy-800 hover:bg-slate-100"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden">
          <nav className="flex flex-col space-y-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-navy-800"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
            {isStaff && (
              <Button asChild variant="outline" className="w-full justify-start">
                <Link href="/admin" prefetch={false} onClick={() => setMobileOpen(false)}>
                  <ShieldCheck className="h-4 w-4 text-gold-600" />
                  Admin Portal
                </Link>
              </Button>
            )}
            {isAuthenticated ? (
              <Button asChild variant="royal" className="w-full">
                <Link href="/dashboard" prefetch={false} onClick={() => setMobileOpen(false)}>
                  My Dashboard
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="w-full">
                  <Link href="/auth/login" onClick={() => setMobileOpen(false)}>
                    Login
                  </Link>
                </Button>
                <Button asChild variant="royal" className="w-full">
                  <Link href="/auth/register" onClick={() => setMobileOpen(false)}>
                    Register
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
