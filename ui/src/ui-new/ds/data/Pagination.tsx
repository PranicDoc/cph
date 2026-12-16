import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "../actions/IconButton";
import { Inline } from "../layout/Stack";
import { Text } from "../typography/Text";

/** Page controls under a list: "21 to 40 of 132" with previous and next. Page is zero-based. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  label = "Pages",
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  if (total <= pageSize) return null;
  const first = page * pageSize + 1;
  const last = Math.min(total, (page + 1) * pageSize);
  const lastPage = Math.ceil(total / pageSize) - 1;
  return (
    <Inline as="nav" aria-label={label} justify="between" gap="sm" className="px-1">
      <Text size="sm" tone="muted" numeric aria-live="polite">
        {first.toLocaleString()} to {last.toLocaleString()} of {total.toLocaleString()}
      </Text>
      <Inline gap="2xs">
        <IconButton label="Previous page" icon={<ChevronLeft />} intent="secondary" size="sm" disabled={page <= 0} onClick={() => onPageChange(page - 1)} />
        <IconButton label="Next page" icon={<ChevronRight />} intent="secondary" size="sm" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)} />
      </Inline>
    </Inline>
  );
}
