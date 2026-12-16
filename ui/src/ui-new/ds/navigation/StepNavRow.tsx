import { forwardRef, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Text } from "../typography/Text";

/** One step in a step list: its name, a one-line summary and its state. The current one is marked. */
export const StepNavRow = forwardRef<
  HTMLButtonElement,
  { title: ReactNode; summary?: ReactNode; trailing?: ReactNode; current?: boolean; disabled?: boolean; onSelect: () => void; className?: string }
>(function StepNavRow({ title, summary, trailing, current, disabled, onSelect, className }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-current={current ? "step" : undefined}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
        "hover:bg-[var(--hl-primary-soft)] focus-visible:bg-[var(--hl-primary-soft)] disabled:opacity-60",
        current && "bg-[var(--hl-primary-soft)] ring-1 ring-inset ring-[var(--hl-hair-strong)]",
        className
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <Text as="span" weight="semibold" truncate>{title}</Text>
        {summary && <Text as="span" size="sm" tone="muted" truncate>{summary}</Text>}
      </span>
      {trailing}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--color-text-light)] md:hidden" />
    </button>
  );
});
