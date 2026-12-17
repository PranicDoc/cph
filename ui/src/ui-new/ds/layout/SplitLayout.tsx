import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Main content with a side column (next steps, checklists). On a phone the side column follows the
 * main content; from large screens it sits on the right and stays in view while the page scrolls.
 */
export function SplitLayout({ aside, children, asideLabel, className }: { aside: ReactNode; children: ReactNode; asideLabel?: string; className?: string }) {
  return (
    <div className={cn("grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] lg:items-start", className)}>
      <div data-tour="main" className="flex min-w-0 flex-col gap-5">{children}</div>
      <aside data-tour="aside" aria-label={asideLabel} className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-24">
        {aside}
      </aside>
    </div>
  );
}
