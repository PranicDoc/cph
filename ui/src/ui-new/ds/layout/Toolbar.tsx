import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Search, filters and view switches above a list. Search grows; the rest wraps under it on phones. */
export function Toolbar({ children, label = "List controls", className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div role="group" aria-label={label} data-tour="toolbar" className={cn("flex flex-wrap items-center gap-2 [&>[role=search]]:min-w-[min(100%,260px)]", className)}>
      {children}
    </div>
  );
}
