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
  isPreview?: boolean;
}

/**
 * Sticky horizontal navigation bar below the profile header that smoothly scrolls
 * to active profile sections and tracks reading position without clipping headings.
 */
export function ProfileSectionNav({ items, isPreview = false }: ProfileSectionNavProps) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? "");
  const navContainerRef = useRef<HTMLElement | null>(null);
  const stickyWrapperRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const manualLockUntilRef = useRef<number>(0);

  const stickyTopOffsetPx = isPreview ? 0 : 64;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hashId = window.location.hash.replace(/^#/, "");
    if (hashId && items.some((item) => item.id === hashId)) {
      setActiveId(hashId);
    }
  }, [items]);

  useEffect(() => {
    if (items.length === 0) return;
    setActiveId((prev) => (items.some((item) => item.id === prev) ? prev : items[0].id));

    if (typeof IntersectionObserver === "undefined") return;

    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const topMargin = -(stickyTopOffsetPx + 72);
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualLockUntilRef.current) {
          return;
        }
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0 && visible[0].target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: `${topMargin}px 0px -55% 0px`,
        threshold: [0, 0.2, 0.5],
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [items, stickyTopOffsetPx]);

  useEffect(() => {
    const navEl = navContainerRef.current;
    const activeEl = buttonRefs.current[activeId];
    // Scroll ONLY the horizontal nav strip locally; calling scrollIntoView() on a sticky
    // button aborts concurrent window smooth scrolling in Chromium browsers.
    if (navEl && activeEl && typeof navEl.scrollTo === "function") {
      try {
        const targetLeft = Math.max(
          0,
          activeEl.offsetLeft - navEl.clientWidth / 2 + activeEl.clientWidth / 2
        );
        navEl.scrollTo({
          left: targetLeft,
          behavior: "auto",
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
    manualLockUntilRef.current = Date.now() + 750;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";

    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      const navHeight = stickyWrapperRef.current?.getBoundingClientRect().height || 52;
      const targetRect = target.getBoundingClientRect();
      const topClearance = stickyTopOffsetPx + navHeight + 16;

      // On desktop, the sidebar containing #contact is sticky: if #contact is already
      // comfortably visible in the viewport, avoid jarring backward scroll and highlight it.
      const stickyAside = target.closest("aside");
      const asideIsSticky =
        stickyAside &&
        typeof window.getComputedStyle === "function" &&
        window.getComputedStyle(stickyAside).position === "sticky";
      const alreadyVisibleInStickyAside =
        Boolean(asideIsSticky) &&
        targetRect.top >= topClearance - 24 &&
        targetRect.bottom <= window.innerHeight;

      if (!alreadyVisibleInStickyAside) {
        const desiredTop = Math.max(0, window.scrollY + targetRect.top - topClearance);
        window.scrollTo({
          top: desiredTop,
          behavior,
        });
      }

      if (typeof target.animate === "function" && !reduceMotion) {
        target.animate(
          [
            { boxShadow: "0 0 0 0 rgba(212, 175, 55, 0)" },
            { boxShadow: "0 0 0 3px rgba(212, 175, 55, 0.55)" },
            { boxShadow: "0 0 0 0 rgba(212, 175, 55, 0)" },
          ],
          { duration: 900, easing: "ease-out" }
        );
      }
    } else if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({
        behavior,
        block: "start",
      });
    }

    if (typeof window !== "undefined" && window.history?.replaceState) {
      window.history.replaceState(null, "", `#${id}`);
    }
  }

  return (
    <div
      ref={stickyWrapperRef}
      data-profile-section-nav="sticky"
      className={cn(
        "sticky z-30 mt-6 border-y border-slate-200/90 bg-white/95 shadow-[0_4px_16px_rgba(16,43,89,0.05)] backdrop-blur supports-[backdrop-filter]:bg-white/90",
        isPreview ? "top-0" : "top-16"
      )}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <nav
          ref={navContainerRef}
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
