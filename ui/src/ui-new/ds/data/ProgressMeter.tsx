import { cn } from "@/lib/utils";

/** A thin bar for how much of a set is done, read out as "value of max". */
export function ProgressMeter({ label, value, max, className }: { label: string; value: number; max: number; className?: string }) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[var(--hl-hair)]", className)}
    >
      <div className="h-full rounded-full bg-[var(--color-primary)] transition-[width] duration-300" style={{ width: `${percent}%` }} />
    </div>
  );
}
