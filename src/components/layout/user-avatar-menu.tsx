"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
  User,
} from "lucide-react";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Badge } from "@/components/ui/badge";
import type { AccountType } from "@/types/database";

export interface NavbarUserSummary {
  name: string;
  email: string;
  avatarUrl?: string | null;
  accountType: AccountType;
  isPremiumActive: boolean;
  planLabel?: string;
}

export function UserAvatarMenu({ user }: { user: NavbarUserSummary }) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuItemsRef = useRef<Array<HTMLElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [liveAvatarUrl, setLiveAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [liveName, setLiveName] = useState<string>(user.name);

  useEffect(() => {
    setLiveAvatarUrl(user.avatarUrl ?? null);
    setLiveName(user.name);
  }, [user.avatarUrl, user.name]);

  useEffect(() => {
    function handleAvatarUpdated(evt: Event) {
      const custom = evt as CustomEvent<{ avatarUrl?: string | null; fullName?: string }>;
      if ("avatarUrl" in (custom.detail ?? {})) {
        setLiveAvatarUrl(custom.detail.avatarUrl ?? null);
      }
      if (custom.detail?.fullName) {
        setLiveName(custom.detail.fullName);
      }
    }
    window.addEventListener("biznex:avatar-updated", handleAvatarUpdated);
    return () => window.removeEventListener("biznex:avatar-updated", handleAvatarUpdated);
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = menuItemsRef.current.filter(
          (el): el is HTMLElement => Boolean(el)
        );
        if (items.length === 0) return;
        const activeIdx = items.indexOf(document.activeElement as HTMLElement);
        const nextIdx =
          e.key === "ArrowDown"
            ? (activeIdx + 1) % items.length
            : (activeIdx - 1 + items.length) % items.length;
        items[nextIdx]?.focus();
      }
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      setOpen(false);
      window.location.assign("/");
      router.refresh();
    }
  }

  const displayName = liveName || user.email.split("@")[0] || "Account";
  const accountLabel = user.accountType === "business" ? "Business" : "Individual";

  const navItems = [
    { href: "/dashboard/profiles", label: "My Profile", icon: User },
    { href: "/dashboard", label: "My Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/settings", label: "Account Settings", icon: Settings },
    { href: "/dashboard/billing", label: "Subscription & Billing", icon: CreditCard },
    { href: "/dashboard/articles", label: "My Articles", icon: BookOpen },
  ];

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Open account menu for ${displayName}`}
        className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white p-0.5 pr-2 transition hover:border-royal-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-royal-500"
      >
        <MemberAvatar
          src={liveAvatarUrl}
          name={displayName}
          email={user.email}
          accountType={user.accountType}
          isPremiumActive={user.isPremiumActive}
          size="sm"
        />
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account navigation menu"
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 bg-white py-2 shadow-xl ring-1 ring-black/5"
        >
          <div className="border-b border-slate-100 px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <MemberAvatar
                src={liveAvatarUrl}
                name={displayName}
                email={user.email}
                accountType={user.accountType}
                isPremiumActive={user.isPremiumActive}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy-900">
                  {displayName}
                </p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <Badge variant="outline" className="text-[10px]">
                {accountLabel}
              </Badge>
              <Badge
                variant={user.isPremiumActive ? "royal" : "neutral"}
                className="text-[10px]"
              >
                {user.planLabel ||
                  (user.isPremiumActive
                    ? `${accountLabel} Premium`
                    : `${accountLabel} Free`)}
              </Badge>
            </div>
          </div>

          <div className="py-1.5">
            {navItems.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  ref={(el) => {
                    menuItemsRef.current[idx] = el;
                  }}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-900 focus:bg-slate-100 focus:outline-none"
                >
                  <Icon className="h-4 w-4 text-slate-500" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-1">
            <button
              type="button"
              role="menuitem"
              disabled={loggingOut}
              ref={(el) => {
                menuItemsRef.current[navItems.length] = el;
              }}
              onClick={() => void handleLogout()}
              className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none"
            >
              <LogOut className="h-4 w-4" />
              <span>{loggingOut ? "Signing out..." : "Logout"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
