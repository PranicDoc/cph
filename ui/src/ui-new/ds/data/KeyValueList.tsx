import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KeyValueItem = { label: ReactNode; value: ReactNode; key?: string };

/** Label and value pairs, such as a patient's details. Two columns on wide screens, one on phones. */
export function KeyValueList({ items, columns = 2, className }: { items: KeyValueItem[]; columns?: 1 | 2 | 3; className?: string }) {
  return (
    <dl
      className={cn(
        "m-0 grid gap-x-6 gap-y-4",
        columns === 1 && "grid-cols-1",
        columns === 2 && "grid-cols-1 sm:grid-cols-2",
        columns === 3 && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
        className
      )}
    >
      {items.map((item, i) => (
        <div key={item.key ?? i} className="flex min-w-0 flex-col gap-1">
          <dt className="text-xs font-medium text-[var(--color-text-light)]">{item.label}</dt>
          <dd className="m-0 text-sm break-words text-[var(--color-text)]">{item.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
