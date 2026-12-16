import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { toneDot, toneSoft, type Tone } from "../tokens";

/** Short status with a coloured dot, such as Active, Pending or Failed. Never colour alone: the label says it. */
export function StatusPill({ tone = "neutral", children, dot = true, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap", toneSoft[tone], className)}>
      {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full", toneDot[tone])} />}
      {children}
    </span>
  );
}

/** Small count or label, such as a plan name or "New". */
export function Tag({ tone = "brand", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-semibold uppercase tracking-[0.04em]", toneSoft[tone], className)}>{children}</span>;
}
