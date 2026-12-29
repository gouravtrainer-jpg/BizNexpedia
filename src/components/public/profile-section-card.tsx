import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ProfileSectionCardProps {
  id: string;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  iconTone?: "navy" | "gold" | "emerald";
  rightSlot?: ReactNode;
  className?: string;
  children: ReactNode;
}

const ICON_TONES = {
  navy: "border-[#102B59]/10 bg-[#102B59]/[0.07] text-[#102B59]",
  gold: "border-[#D4AF37]/40 bg-[#F2D98B]/25 text-[#845E18]",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

/**
 * Shared polished section container for all dynamic BizNexpedia public profile blocks.
 */
export function ProfileSectionCard({
  id,
  title,
  subtitle,
  icon,
  iconTone = "navy",
  rightSlot,
  className,
  children,
}: ProfileSectionCardProps) {
  return (
    <section
      id={id}
      className={cn(
        "scroll-mt-36 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_14px_rgba(16,43,89,0.04)] transition-shadow duration-200 hover:shadow-[0_6px_22px_rgba(16,43,89,0.07)]",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-[#F5F7FB]/65 px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
              ICON_TONES[iconTone]
            )}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-bold leading-snug text-[#14243A] sm:text-xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#667085]">{subtitle}</p>
            )}
          </div>
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>

      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}
