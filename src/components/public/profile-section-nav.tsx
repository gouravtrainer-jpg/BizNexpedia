"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface ProfileNavItem {
  id: string;
  label: string;
  count?: number;
}

interface ProfileSectionNavProps {
  items: ProfileNavItem[];
}

/**
 * Sticky horizontal navigation bar below the profile header that smoothly scrolls
 * to active profile sections and tracks reading position without clipping headings.
 */
export function ProfileSectionNav({ items }: ProfileSectionNavProps) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? "");
  const buttonRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    if (items.length === 0) return;
    setActiveId((prev) => (items.some((item) => item.id === prev) ? prev : items[0].id));

    if (typeof IntersectionObserver === "undefined") return;

    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0 && visible[0].target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-140px 0px -58% 0px",
        threshold: [0, 0.25, 0.6],
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    const activeEl = buttonRefs.current[activeId];
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      try {
        activeEl.scrollIntoView({
          behavior: "auto",
          inline: "center",
          block: "nearest",
        });
      } catch {
        // Ignore in non-DOM test environments
      }
    }
  }, [activeId]);

  if (items.length <= 1) return null;

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    setActiveId(id);
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    if (typeof window !== "undefined" && window.history?.replaceState) {
      window.history.replaceState(null, "", `#${id}`);
    }
  }

  return (
    <div
      data-profile-section-nav="sticky"
      className="sticky top-16 z-30 mt-6 border-y border-slate-200/90 bg-white/95 shadow-[0_4px_16px_rgba(16,43,89,0.05)] backdrop-blur supports-[backdrop-filter]:bg-white/90"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Profile sections"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-2.5"
        >
          {items.map((item) => {
            const isActive = activeId === item.id;
            return (
              <a
                key={item.id}
                ref={(el) => {
                  buttonRefs.current[item.id] = el;
                }}
                href={`#${item.id}`}
                onClick={(e) => handleNavClick(e, item.id)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-1 sm:text-[13px]",
                  isActive
                    ? "bg-[#102B59] text-white shadow-xs ring-1 ring-[#D4AF37]/60"
                    : "text-[#667085] hover:bg-slate-100 hover:text-[#14243A]"
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#D4AF37]"
                  />
                )}
                <span>{item.label}</span>
                {typeof item.count === "number" && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                      isActive
                        ? "bg-white/20 text-[#F2D98B]"
                        : "bg-slate-100 text-slate-600"
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </a>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
