import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Stack } from "../layout/Stack";
import { Text } from "../typography/Text";

type ListRowProps = {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Right side: a pill, an amount or buttons. */
  trailing?: ReactNode;
  /** Makes the whole row a button. Keep buttons out of `trailing` when you set this. */
  onSelect?: () => void;
  /** Accessible name for the row button when the title alone is not enough. */
  selectLabel?: string;
  chevron?: boolean;
  /** Marks the row that is open beside the list. */
  selected?: boolean;
  className?: string;
};

/** One row in a list: the phone form of a table row, and the base for menus and settings lists. */
export function ListRow({ leading, title, subtitle, trailing, onSelect, selectLabel, chevron, selected, className }: ListRowProps) {
  const body = (
    <>
      {leading}
      <Stack gap="none" className="min-w-0 flex-1 text-left">
        <Text as="span" weight="medium" truncate>{title}</Text>
        {subtitle && <Text as="span" size="sm" tone="muted" truncate>{subtitle}</Text>}
      </Stack>
      {trailing}
      {(chevron ?? Boolean(onSelect)) && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--color-text-light)]" />}
    </>
  );
  const rowClass = cn("flex min-h-14 w-full items-center gap-3 px-4 py-2.5", className);
  if (onSelect) {
    return (
      <li className="list-none">
        <button
          type="button"
          onClick={onSelect}
          aria-label={selectLabel}
          aria-current={selected ? "true" : undefined}
          className={cn(
            rowClass,
            "rounded-xl transition-colors hover:bg-[var(--hl-primary-soft)] focus-visible:bg-[var(--hl-primary-soft)]",
            selected && "bg-[var(--hl-primary-soft)] ring-1 ring-inset ring-[var(--hl-hair-strong)]"
          )}
        >
          {body}
        </button>
      </li>
    );
  }
  return <li className={cn(rowClass, "list-none")}>{body}</li>;
}

/** Wraps ListRows with hairlines between them. */
export function List({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <ul aria-label={label} className={cn("m-0 flex flex-col divide-y divide-[var(--hl-hair)] p-0", className)}>
      {children}
    </ul>
  );
}
