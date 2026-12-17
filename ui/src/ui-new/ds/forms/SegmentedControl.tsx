import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Segment<V extends string> = { value: V; label: ReactNode; count?: number };

/**
 * Pick one of a few views, such as "All, Active, Closed". A radio group under the hood, so arrow
 * keys move the choice and screen readers hear "1 of 3".
 */
export function SegmentedControl<V extends string>({
  label,
  value,
  onChange,
  segments,
  size = "md",
  block,
  className,
}: {
  label: string;
  value: V;
  onChange: (next: NoInfer<V>) => void;
  segments: Segment<NoInfer<V>>[];
  size?: "sm" | "md";
  block?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, segments.findIndex((s) => s.value === value));
  const move = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + segments.length) % segments.length;
    onChange(segments[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      data-tour="filters"
      aria-label={label}
      onKeyDown={move}
      className={cn("inline-flex rounded-xl bg-[var(--hl-field)] p-1 ring-1 ring-inset ring-[var(--hl-hair)]", block && "flex w-full", className)}
    >
      {segments.map((s, i) => {
        const on = s.value === value;
        return (
          <button
            key={s.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(s.value)}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap transition-colors",
              size === "md" ? "h-8 px-3.5 text-[13px]" : "h-7 px-2.5 text-xs",
              on ? "bg-[var(--hl-glass-strong)] text-[var(--color-text)] shadow-sm" : "text-[var(--color-text-light)] hover:text-[var(--color-text)]"
            )}
          >
            {s.label}
            {s.count !== undefined && " "}
            {s.count !== undefined && <span className="tabular-nums text-[var(--color-text-light)]">{s.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
