import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A short list of points, such as what changed in an update. */
export function BulletList({ items, className }: { items: ReactNode[]; className?: string }) {
  return (
    <ul className={cn("m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-[1.55] text-[var(--color-text)] marker:text-[var(--color-primary)]", className)}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
