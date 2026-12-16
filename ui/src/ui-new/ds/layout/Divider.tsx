import type { ReactNode } from "react";

/** A thin rule, optionally with a word in the middle such as "or". */
export function Divider({ label }: { label?: ReactNode }) {
  if (!label) return <hr className="m-0 border-0 border-t border-[var(--hl-hair)]" />;
  return (
    <div role="separator" className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.08em] text-[var(--color-text-light)]">
      <span className="h-px flex-1 bg-[var(--hl-hair)]" />
      {label}
      <span className="h-px flex-1 bg-[var(--hl-hair)]" />
    </div>
  );
}
