import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A group of controls that can be switched off together. When disabled it is also inert, so custom
 * controls like sliders can't be reached either, and it dims to show it is waiting on something.
 */
export function Fieldset({ label, disabled, children, className }: { label: string; disabled?: boolean; children: ReactNode; className?: string }) {
  return (
    <fieldset aria-label={label} disabled={disabled} inert={disabled} className={cn("m-0 flex min-w-0 flex-col gap-4 border-0 p-0", disabled && "opacity-50", className)}>
      {children}
    </fieldset>
  );
}
