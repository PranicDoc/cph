import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { toneDot, type Tone } from "../tokens";

export type QueueItem = {
  id: string;
  tone: Tone;
  /** What is waiting, such as "3 closed cases need a PDF". */
  text: ReactNode;
  /** The one step for it, such as "View". */
  action?: { label: string; onClick: () => void; ariaLabel?: string };
};

/** A short list of work waiting: a coloured dot, what it is, and the step to take, one per row. */
export function QueueList({ items, empty }: { items: QueueItem[]; empty?: ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((item, i) => (
        <li key={item.id} className={cn("flex min-h-12 items-center gap-3 py-2.5", i > 0 && "border-t border-[var(--hl-hair)]")}>
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", toneDot[item.tone])} />
          <span className="min-w-0 flex-1 text-sm text-[var(--color-text)]">{item.text}</span>
          {item.action && (
            <button
              type="button"
              onClick={item.action.onClick}
              aria-label={item.action.ariaLabel}
              className="shrink-0 rounded text-sm font-semibold text-[var(--hl-accent-text)] underline underline-offset-2 hover:no-underline"
            >
              {item.action.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
