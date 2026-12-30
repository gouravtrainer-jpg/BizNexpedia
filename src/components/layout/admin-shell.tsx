"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  EyeOff,
  FileEdit,
  FilePlus2,
  FileWarning,
  Globe,
  History,
  LayoutDashboard,
  Layers,
  LogOut,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Tags,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { UserAvatarMenu } from "@/components/layout/user-avatar-menu";
import { cn } from "@/lib/utils";
import type { AccountType } from "@/types/database";

const ADMIN_MODULES: ReadonlyArray<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match: "exact" | "prefix" | "query";
  adminOnly?: boolean;
}> = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, match: "exact" },
  { href: "/admin/profiles", label: "All Profiles", icon: Layers, match: "exact" },
  { href: "/admin/profiles?editorial=submitted", label: "Pending Approvals", icon: Clock, match: "query" },
  { href: "/admin/profiles?editorial=under_review", label: "Under Review", icon: FileEdit, match: "query" },
  { href: "/admin/profiles?editorial=changes_requested", label: "Changes Requested", icon: FileWarning, match: "query" },
  { href: "/admin/profiles?editorial=approved", label: "Approved Profiles", icon: CheckCircle2, match: "query" },
  { href: "/admin/profiles?publication=published", label: "Published Profiles", icon: Globe, match: "query" },
  { href: "/admin/profiles?publication=unpublished", label: "Unpublished Profiles", icon: EyeOff, match: "query" },
  { href: "/admin/profiles?publication=suspended", label: "Suspended Profiles", icon: ShieldAlert, match: "query" },
  { href: "/admin/profiles/reviews", label: "Profile Reviews", icon: Star, match: "prefix", adminOnly: true },
  { href: "/admin/categories", label: "IAC & WKA Categories", icon: Tags, match: "prefix", adminOnly: true },
  { href: "/admin/payments", label: "Payments", icon: CreditCard, match: "prefix", adminOnly: true },
  { href: "/admin/subscriptions", label: "Subscriptions & Renewals", icon: RefreshCw, match: "prefix", adminOnly: true },
  { href: "/admin/verification", label: "Verification Requests", icon: BadgeCheck, match: "prefix", adminOnly: true },
  { href: "/admin/users", label: "Contributors & Users", icon: Users, match: "prefix", adminOnly: true },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3, match: "prefix", adminOnly: true },
  { href: "/admin/notifications", label: "Notifications", icon: Bell, match: "prefix", adminOnly: true },
  { href: "/admin/roles", label: "Roles & Permissions", icon: ShieldCheck, match: "prefix", adminOnly: true },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: History, match: "prefix", adminOnly: true },
  { href: "/admin/settings", label: "Platform Settings", icon: Settings, match: "prefix", adminOnly: true },
  { href: "/admin/articles", label: "Article Dashboard", icon: BookOpen, match: "exact" },
  { href: "/admin/articles/new", label: "Create Article", icon: FilePlus2, match: "prefix" },
  { href: "/admin/articles?editorial=draft", label: "Draft Articles", icon: FileEdit, match: "query" },
  { href: "/admin/articles?editorial=submitted", label: "Articles Pending Review", icon: Clock, match: "query" },
  { href: "/admin/articles?scheduled=1", label: "Scheduled Articles", icon: Clock, match: "query", adminOnly: true },
  { href: "/admin/articles?publication=published", label: "Published Articles", icon: Globe, match: "query" },
  { href: "/admin/articles?publication=unpublished", label: "Unpublished Articles", icon: EyeOff, match: "query" },
  { href: "/admin/articles?editorial=rejected", label: "Rejected Articles", icon: ShieldAlert, match: "query" },
  { href: "/admin/articles/authors", label: "Author Applications & Reports", icon: Users, match: "prefix", adminOnly: true },
  { href: "/admin/articles/comments", label: "Article Comments", icon: MessageSquare, match: "prefix", adminOnly: true },
  { href: "/admin/articles/reviews", label: "Article Reviews", icon: Star, match: "prefix", adminOnly: true },
  { href: "/admin/articles/categories", label: "Categories & Tags", icon: Tags, match: "prefix", adminOnly: true },
  { href: "/admin/articles/analytics", label: "Article Analytics", icon: BarChart3, match: "prefix", adminOnly: true },
];

export function AdminShell({
  userName,
  userEmail,
  avatarUrl = null,
  accountType = "individual",
  isPremiumActive = false,
  planLabel,
  roles,
  children,
}: {
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
  accountType?: AccountType;
  isPremiumActive?: boolean;
  planLabel?: string;
  roles: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isAdmin = roles.includes("admin") || roles.includes("super_admin");
  const visibleModules = ADMIN_MODULES.filter((item) => !item.adminOnly || isAdmin);
  const currentFull = searchParams.toString()
    ? `${pathname}?${searchParams.toString()}`
    : pathname;

  return (
    <div className="flex min-h-screen bg-slate-100">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-navy-900 text-slate-200 lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-navy-700 px-5">
          <BrandLogo variant="light" />
          <span className="rounded bg-gold-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-gold-300">
            Admin
          </span>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
          {visibleModules.map((item) => {
            const active =
              item.match === "query"
                ? currentFull === item.href
                : item.match === "exact"
                ? currentFull === item.href
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  active
                    ? "bg-royal-600 text-white"
                    : "text-slate-300 hover:bg-navy-800 hover:text-white"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-navy-700 p-4">
          <div className="mb-3">
            <p className="truncate text-xs font-semibold text-white">
              {userName || userEmail}
            </p>
            <p className="truncate text-[11px] uppercase tracking-wider text-gold-300">
              {roles.join(", ")}
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/dashboard"
              className="flex-1 rounded-md border border-navy-600 px-2.5 py-1.5 text-center text-xs text-slate-300 hover:bg-navy-800"
            >
              Contributor
            </Link>
            <form action="/api/auth/signout" method="POST">
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md border border-navy-600 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-navy-800"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-serif text-lg font-bold text-navy-900 lg:hidden">
              BizNexpedia Admin
            </span>
            <span className="hidden text-xs font-medium text-slate-500 lg:inline">
              Governance · Editorial Review · Trust & Safety · Revenue
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-medium text-royal-600 hover:underline"
            >
              View Public Site →
            </Link>
            <UserAvatarMenu
              user={{
                name: userName,
                email: userEmail,
                avatarUrl,
                accountType,
                isPremiumActive,
                planLabel,
              }}
            />
          </div>
        </header>

        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
          {visibleModules.slice(0, 10).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-navy-800"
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
