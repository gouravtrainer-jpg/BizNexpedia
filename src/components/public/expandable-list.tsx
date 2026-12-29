"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface ExpandableListProps {
  children: ReactNode[];
  initialCount?: number;
  itemLabel?: string;
}

/**
 * Cleanly limits long editorial lists (publications, books, projects) initially
 * and lets visitors expand all items inline without leaving the page.
 */
export function ExpandableList({
  children,
  initialCount = 4,
  itemLabel = "items",
}: ExpandableListProps) {
  const [expanded, setExpanded] = useState(false);
  const total = children.length;
  const isCollapsible = total > initialCount;
  const visibleItems = isCollapsible && !expanded ? children.slice(0, initialCount) : children;

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">{visibleItems}</div>

      {isCollapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F5F7FB] px-3.5 py-1.5 text-xs font-semibold text-[#102B59] transition-colors hover:border-[#D4AF37] hover:bg-amber-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
        >
          {expanded ? (
            <>
              Show Fewer {itemLabel} <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Show All {total} {itemLabel} <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      )}
    </div>
  );
}
