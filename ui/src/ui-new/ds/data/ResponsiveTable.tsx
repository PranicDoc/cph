import { ArrowDown, ArrowUp, ChevronsUpDown, RefreshCw } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Button } from "../actions/Button";
import { useIsPhone } from "../hooks/useBreakpoint";
import { Stack } from "../layout/Stack";
import { Text } from "../typography/Text";
import { Banner } from "../feedback/Banner";

export type TableColumn<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Value to sort by. A column without one can't be sorted. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "start" | "end";
  /** CSS width on desktop, such as "28%" or "120px". */
  width?: string;
  /**
   * Role on the phone card: "title" and "subtitle" head the card, "trailing" sits at its right,
   * "detail" (the default) lists under it, "hidden" leaves it off.
   */
  phone?: "title" | "subtitle" | "trailing" | "detail" | "hidden";
  /** What the phone card shows for this column, when it should differ from the desktop cell. */
  phoneCell?: (row: T) => ReactNode;
  /** Leaves the column off desktop screens narrower than this, so the rest keep their room. */
  wideOnly?: "xl";
};

type ResponsiveTableProps<T> = {
  /** Spoken name of the table, such as "Patients". */
  label: string;
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  /** Shown when there are no rows; use EmptyState. */
  empty?: ReactNode;
  /** Opens the row. The row's first cell gets the keyboard focus target. */
  onRowSelect?: (row: T) => void;
  /** Name for the row's open action, such as (p) => `Open ${p.name}`. */
  rowSelectLabel?: (row: T) => string;
  initialSort?: { id: string; direction: "asc" | "desc" };
  /**
   * Buttons or a menu for the row, such as an ActionMenu. They sit in their own last column on
   * desktop and beside the status on phones (wrapping under the title when space is short),
   * above the row's open button, so clicking them never opens the row.
   */
  rowActions?: (row: T) => ReactNode;
  /**
   * How phones show the rows: "cards" (default) gives each row its own card with its details;
   * "list" puts the rows in one card, split by hairlines, with only the title, subtitle and status.
   */
  phoneLayout?: "cards" | "list";
  /** Width of the actions column: "menu" for a single row menu, "buttons" (default) for a few buttons. */
  actionsWidth?: "menu" | "buttons";
  className?: string;
};

/** Stops a click inside the actions slot from reaching the row. */
function ActionsSlot({ children, className, tour }: { children: ReactNode; className?: string; tour?: string }) {
  return (
    <span className={cn("inline-flex items-center justify-end gap-1.5", className)} data-tour={tour} onClick={(e) => e.stopPropagation()}>
      {children}
    </span>
  );
}

type Sort = { id: string; direction: "asc" | "desc" } | null;

function compare(a: string | number | null | undefined, b: string | number | null | undefined) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true });
}

/**
 * Lists of records: a sortable table on desktop and a stack of cards on phones, from one set of
 * columns. Loading, error and empty states are built in so every list behaves the same.
 */
export function ResponsiveTable<T>({
  label,
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  onRowSelect,
  rowSelectLabel,
  initialSort,
  rowActions,
  phoneLayout = "cards",
  actionsWidth = "buttons",
  className,
}: ResponsiveTableProps<T>) {
  const isPhone = useIsPhone();
  const [sort, setSort] = useState<Sort>(initialSort ?? null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sortValue) return rows;
    const out = [...rows].sort((a, b) => compare(col.sortValue!(a), col.sortValue!(b)));
    return sort.direction === "desc" ? out.reverse() : out;
  }, [rows, columns, sort]);

  if (error) {
    return (
      <Banner tone="danger" title="This list didn't load" actions={onRetry && <Button size="sm" icon={<RefreshCw />} onClick={onRetry}>Try again</Button>}>
        {error}
      </Banner>
    );
  }

  if (!loading && rows.length === 0) return <>{empty ?? <Text tone="muted" className="py-10 text-center">Nothing here yet.</Text>}</>;

  if (isPhone) {
    const title = columns.find((c) => c.phone === "title") ?? columns[0];
    const subtitle = columns.find((c) => c.phone === "subtitle");
    const trailing = columns.find((c) => c.phone === "trailing");
    const asList = phoneLayout === "list";
    const details = asList ? [] : columns.filter((c) => c !== title && c !== subtitle && c !== trailing && c.phone !== "hidden");
    if (loading) {
      return (
        <Stack gap="xs" aria-busy="true" aria-label={label} data-tour="list">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </Stack>
      );
    }
    return (
      <Stack
        as="ul"
        gap={asList ? "none" : "xs"}
        aria-label={label}
        className={cn("m-0 p-0", asList && "hl-surface overflow-hidden rounded-2xl", className)}
        data-tour="list"
      >
        {sorted.map((row, rowIndex) => {
          // Block, so a long name or a description inside the title wraps within its column
          // instead of running under the status and actions.
          const titleContent = (
            <Text as="span" weight="semibold" className="block min-w-0 [overflow-wrap:anywhere]">
              {(title.phoneCell ?? title.cell)(row)}
            </Text>
          );
          const aside = (trailing || rowActions) && (
            <span className="pointer-events-none relative z-10 ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
              {trailing && <span className="shrink-0">{(trailing.phoneCell ?? trailing.cell)(row)}</span>}
              {rowActions && (
                <ActionsSlot className="pointer-events-auto flex-wrap" tour={rowIndex === 0 ? "row-actions" : undefined}>
                  {rowActions(row)}
                </ActionsSlot>
              )}
            </span>
          );
          return (
            <li
              key={rowKey(row)}
              className={cn(
                "relative list-none",
                asList ? "border-b border-[var(--hl-hair)] px-4 py-3.5 last:border-b-0" : "hl-surface rounded-2xl p-4"
              )}
            >
              {/* Title, then the status and actions. They wrap under the title when the row is too
                  narrow, so a long name, a pill and wide buttons never draw over one another. */}
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
                  {onRowSelect ? (
                    // The open button's ::after covers the whole card, so a tap anywhere opens the
                    // row; the actions sit above it and keep their own clicks.
                    <button
                      type="button"
                      onClick={() => onRowSelect(row)}
                      aria-label={rowSelectLabel?.(row)}
                      className={cn(
                        "block w-full min-w-0 text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-[var(--hl-ring)]",
                        asList ? "focus-visible:after:ring-inset" : "after:rounded-2xl"
                      )}
                    >
                      {titleContent}
                    </button>
                  ) : (
                    titleContent
                  )}
                  {subtitle && (
                    <Text as="span" size="sm" tone="muted" className="line-clamp-2 [overflow-wrap:anywhere]">
                      {(subtitle.phoneCell ?? subtitle.cell)(row)}
                    </Text>
                  )}
                </span>
                {aside}
              </div>
              {details.length > 0 && (
                <dl className="m-0 mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                  {details.map((c) => (
                    <div key={c.id} className="min-w-0">
                      <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--color-text-light)]">{c.header}</dt>
                      <dd className="m-0 text-[13px] [overflow-wrap:anywhere] text-[var(--color-text)]">{(c.phoneCell ?? c.cell)(row)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </Stack>
    );
  }

  const toggleSort = (id: string) =>
    setSort((s) => (s?.id !== id ? { id, direction: "asc" } : s.direction === "asc" ? { id, direction: "desc" } : null));

  return (
    <div className={cn("hl-surface overflow-hidden rounded-2xl", className)} data-tour="list">
      <Table aria-label={label} aria-busy={loading || undefined} className="table-fixed">
        <TableHeader>
          <TableRow className="border-[var(--hl-hair)] hover:bg-transparent">
            {columns.map((c) => {
              const active = sort?.id === c.id;
              return (
                <TableHead
                  key={c.id}
                  scope="col"
                  style={c.width ? { width: c.width } : undefined}
                  aria-sort={active ? (sort!.direction === "asc" ? "ascending" : "descending") : c.sortValue ? "none" : undefined}
                  className={cn("h-11 px-4 text-xs font-semibold uppercase tracking-[0.05em] text-[var(--color-text-light)]", c.align === "end" && "text-right", c.wideOnly && "hidden xl:table-cell")}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(c.id)}
                      className={cn("inline-flex items-center gap-1 rounded uppercase hover:text-[var(--color-text)]", c.align === "end" && "flex-row-reverse")}
                    >
                      {c.header}
                      {active ? (
                        sort!.direction === "asc" ? <ArrowUp className="size-3.5" aria-hidden="true" /> : <ArrowDown className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </TableHead>
              );
            })}
            {rowActions && (
              <TableHead scope="col" className={cn("h-11 px-4 text-right", actionsWidth === "menu" ? "w-16" : "w-28")}>
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? [0, 1, 2, 3].map((i) => (
                <TableRow key={i} className="border-[var(--hl-hair)]">
                  {columns.map((c) => (
                    <TableCell key={c.id} className={cn("px-4 py-3.5", c.wideOnly && "hidden xl:table-cell")}>
                      <Skeleton className="h-4 w-3/4 rounded" />
                    </TableCell>
                  ))}
                  {rowActions && <TableCell className="px-4 py-3.5" />}
                </TableRow>
              ))
            : sorted.map((row, rowIndex) => (
                <TableRow
                  key={rowKey(row)}
                  onClick={onRowSelect ? () => onRowSelect(row) : undefined}
                  className={cn("border-[var(--hl-hair)]", onRowSelect && "cursor-pointer hover:bg-[var(--hl-primary-soft)]")}
                >
                  {columns.map((c, ci) => (
                    <TableCell key={c.id} className={cn("truncate px-4 py-3 text-sm text-[var(--color-text)]", c.align === "end" && "text-right tabular-nums", c.wideOnly && "hidden xl:table-cell")}>
                      {ci === 0 && onRowSelect ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRowSelect(row);
                          }}
                          aria-label={rowSelectLabel?.(row)}
                          className="max-w-full truncate rounded text-left font-medium hover:text-[var(--hl-accent-text)]"
                        >
                          {c.cell(row)}
                        </button>
                      ) : (
                        c.cell(row)
                      )}
                    </TableCell>
                  ))}
                  {rowActions && (
                    <TableCell className="px-3 py-2 text-right">
                      <ActionsSlot tour={rowIndex === 0 ? "row-actions" : undefined}>{rowActions(row)}</ActionsSlot>
                    </TableCell>
                  )}
                </TableRow>
              ))}
        </TableBody>
      </Table>
    </div>
  );
}
