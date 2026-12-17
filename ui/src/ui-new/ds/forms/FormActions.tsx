import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The buttons at the end of a form. On phones they stay at the bottom of the screen, above the tab
 * bar, so Save is always in reach on long forms.
 */
export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-tour="form-actions"
      className={cn(
        "hl-glass sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 rounded-2xl px-4 py-3",
        "md:static md:mx-0 md:rounded-none md:border-t md:border-[var(--hl-hair)] md:bg-transparent md:px-0 md:pt-5 md:pb-0 md:shadow-none md:backdrop-blur-none",
        className
      )}
    >
      {children}
    </div>
  );
}
