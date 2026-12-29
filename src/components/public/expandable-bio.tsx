"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface ExpandableBioProps {
  leadText: string;
  secondaryText?: string | null;
  collapseThreshold?: number;
}

/**
 * Editorial biography display with smooth Read More / Read Less toggling
 * when combined biography text exceeds the comfortable preview threshold.
 */
export function ExpandableBio({
  leadText,
  secondaryText,
  collapseThreshold = 480,
}: ExpandableBioProps) {
  const cleanLead = leadText.trim();
  const cleanSecondary = (secondaryText ?? "").trim();
  const totalLen = cleanLead.length + cleanSecondary.length;
  const canCollapse = totalLen > collapseThreshold;

  const [expanded, setExpanded] = useState(false);

  const showCollapsedLeadOnly = canCollapse && !expanded && cleanLead.length > 360;
  const visibleLead = showCollapsedLeadOnly
    ? `${cleanLead.slice(0, 355).trimEnd()}...`
    : cleanLead;

  return (
    <div className="space-y-4">
      <div className="border-l-[3px] border-[#D4AF37] pl-4">
        <p className="whitespace-pre-line text-justify text-[15px] font-medium leading-[1.75] text-[#14243A]">
          {visibleLead}
        </p>
      </div>

      {cleanSecondary && (!canCollapse || expanded) && (
        <div className="border-t border-slate-100 pt-4">
          <p className="whitespace-pre-line text-justify text-[14.5px] leading-[1.75] text-slate-600">
            {cleanSecondary}
          </p>
        </div>
      )}

      {canCollapse && (
        <div className="pt-1">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F5F7FB] px-3.5 py-1.5 text-xs font-semibold text-[#102B59] transition-colors hover:border-[#D4AF37] hover:bg-amber-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
          >
            {expanded ? (
              <>
                Read Less <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Read Full Biography <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
