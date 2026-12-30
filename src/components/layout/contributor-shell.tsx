"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { UserAvatarMenu } from "@/components/layout/user-avatar-menu";
import { cn } from "@/lib/utils";
import type { AccountType } from "@/types/database";

const CONTRIBUTOR_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/profiles", label: "My Profiles", icon: FileText },
  { href: "/dashboard/profiles/new", label: "Create Profile", icon: PlusCircle },
  { href: "/dashboard/articles", label: "Articles Workspace", icon: BookOpen },
  { href: "/dashboard/billing", label: "Payments & Plans", icon: CreditCard },
  { href: "/dashboard/verification", label: "Verification", icon: BadgeCheckIcon },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Account Settings", icon: Settings },
];

function BadgeCheckIcon(props: { className?: string }) {
  return <Sparkles className={props.className} />;
}

export function ContributorShell({
  userName,
  userEmail,
  avatarUrl = null,
  accountType = "individual",
  isPremiumActive = false,
  planLabel,
  isStaff,
  children,
}: {
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  planLabel?: string;
  isStaff: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const userSummary = {
    name: userName,
    email: userEmail,
    avatarUrl,
    accountType,
    isPremiumActive,
    planLabel,
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <BrandLogo />
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          {CONTRIBUTOR_NAV.map((item) => {
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-navy-800 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-navy-900"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}

          {isStaff && (
            <div className="pt-4">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Governance
              </p>
              <Link
                href="/admin"
                className="flex items-center gap-3 rounded-lg border border-gold-200 bg-gold-50 px-3 py-2.5 text-sm font-semibold text-navy-900 hover:bg-gold-100"
              >
                <ShieldCheck className="h-4 w-4 text-gold-600" />
                Admin Portal
              </Link>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <MemberAvatar
              src={avatarUrl}
              name={userName || "Contributor"}
              email={userEmail}
              accountType={accountType}
              isPremiumActive={isPremiumActive}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy-900">
                {userName || "Contributor"}
              </p>
              <p className="truncate text-xs text-slate-500">{userEmail}</p>
            </div>
          </div>
          <form action="/api/auth/signout" method="POST">
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop & Mobile Top Header with User Avatar Menu */}
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="lg:hidden">
              <BrandLogo />
            </div>
            <span className="hidden text-xs font-medium text-slate-500 lg:inline">
              Contributor Workspace · {planLabel || (isPremiumActive ? "Premium Member" : "Free Tier")}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard/profiles/new"
              className="hidden rounded-md bg-royal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-royal-700 sm:inline-flex"
            >
              + New Profile
            </Link>
            {isStaff && (
              <Link
                href="/admin"
                className="rounded-md border border-gold-300 bg-gold-50 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-gold-100"
              >
                Admin
              </Link>
            )}
            <UserAvatarMenu user={userSummary} />
          </div>
        </header>

        {/* Mobile sub-nav */}
        <div className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
          {CONTRIBUTOR_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium",
                pathname === item.href
                  ? "bg-navy-800 text-white"
                  : "bg-slate-100 text-slate-700"
              )}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
