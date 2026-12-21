import Link from "next/link";
import { BookOpenCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandLogo({
  variant = "dark",
  showTagline = false,
  className,
}: {
  variant?: "dark" | "light";
  showTagline?: boolean;
  className?: string;
}) {
  const textColor = variant === "light" ? "text-white" : "text-navy-800";
  const subColor = variant === "light" ? "text-slate-300" : "text-slate-500";

  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5 group", className)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-800 text-gold-400 ring-1 ring-gold-500/40 shadow-sm transition-transform group-hover:scale-[1.02]">
        <BookOpenCheck className="h-5 w-5" />
      </div>
      <div className="flex flex-col leading-none">
        <span className={cn("text-lg font-bold tracking-tight", textColor)}>
          Biz<span className="text-royal-600">Nex</span>pedia
        </span>
        {showTagline && (
          <span className={cn("text-[10px] font-medium tracking-wider uppercase mt-0.5", subColor)}>
            Knowledge. Discovery. Identity.
          </span>
        )}
      </div>
    </Link>
  );
}
