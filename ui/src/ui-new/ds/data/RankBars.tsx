/** A ranked list with a bar under each name, scaled to the largest count, such as top protocols. */
export function RankBars({ rows, label }: { rows: { label: string; value: number }[]; label: string }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col gap-4 p-0">
      {rows.map((r) => (
        <li key={r.label} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-[var(--color-text)]">{r.label}</span>
            <span className="tabular-nums text-[var(--color-text-light)]">{r.value}</span>
          </span>
          <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-[var(--hl-hair)]">
            <span className="block h-full rounded-full bg-[var(--color-primary)]" style={{ width: `${max > 0 ? Math.max(4, (r.value / max) * 100) : 0}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
