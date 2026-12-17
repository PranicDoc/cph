import type { ReactNode } from "react";

/** A small tile that opens something: a bold line and a quieter one under it, such as the next patient. */
export function CompactTile({ title, meta, onClick, ariaLabel }: { title: ReactNode; meta?: ReactNode; onClick: () => void; ariaLabel?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="flex min-w-0 flex-col items-start gap-0.5 rounded-xl bg-[var(--hl-field)] px-4 py-3 text-left ring-1 ring-inset ring-[var(--hl-hair)] transition-colors hover:ring-[var(--hl-hair-strong)]"
    >
      <span className="max-w-full truncate text-sm font-semibold text-[var(--color-text)]">{title}</span>
      {meta && <span className="max-w-full truncate text-xs text-[var(--color-text-light)]">{meta}</span>}
    </button>
  );
}
