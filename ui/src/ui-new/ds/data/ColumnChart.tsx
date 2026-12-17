import { cn } from "@/lib/utils";

export type ColumnDatum = { key: string; label: string; value: number; /** Read out in place of the label, such as a full date. */ longLabel?: string };

/**
 * Plain columns for a short run of counts, such as sessions per day for a week. The tallest column
 * is drawn in the brand colour. Screen readers get the figures as a list.
 */
export function ColumnChart({ data, label, height = 140, className }: { data: ColumnDatum[]; label: string; height?: number; className?: string }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  return (
    <figure className={cn("m-0", className)}>
      <figcaption className="sr-only">{label}</figcaption>
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.key}>
            {d.longLabel ?? d.label}: {d.value}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((d) => {
          const pct = max > 0 ? Math.max(d.value > 0 ? 8 : 3, (d.value / max) * 100) : 3;
          const top = max > 0 && d.value === max;
          return (
            <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
              <span className="text-xs font-semibold tabular-nums text-[var(--color-text-light)]">{d.value > 0 ? d.value : ""}</span>
              <span
                title={`${d.longLabel ?? d.label}: ${d.value}`}
                className={cn("w-full rounded-lg", top ? "bg-[var(--color-primary)]" : "bg-[var(--hl-primary-soft)] ring-1 ring-inset ring-[var(--hl-hair)]")}
                style={{ height: `${pct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-2 flex gap-2 sm:gap-3">
        {data.map((d) => (
          <span key={d.key} className="min-w-0 flex-1 truncate text-center text-xs text-[var(--color-text-light)]">
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
