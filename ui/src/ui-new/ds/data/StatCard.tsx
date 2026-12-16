import { TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Inline, Stack } from "../layout/Stack";
import { Surface } from "../surfaces/Surface";
import { Numeral, Text } from "../typography/Text";
import { IconTile } from "./IconTile";
import type { Tone } from "../tokens";

type StatCardProps = {
  label: string;
  /** The figure. null shows an em dash; pass `unavailable` to say why. */
  value: ReactNode | null;
  icon?: ReactNode;
  tone?: Tone;
  /** Change against the last period, such as "+12%". Direction sets the arrow and colour. */
  delta?: { label: string; direction: "up" | "down"; good?: boolean };
  /** Line under the value, such as "of 500 credits". */
  hint?: ReactNode;
  unavailable?: ReactNode;
  loading?: boolean;
  /** Slot under the figure for a sparkline or meter. */
  children?: ReactNode;
  className?: string;
  valueTestId?: string;
};

/** A key figure in a bento grid. */
export function StatCard({ label, value, icon, tone = "brand", delta, hint, unavailable, loading, children, className, valueTestId }: StatCardProps) {
  if (loading) {
    return (
      <Surface className={className} aria-hidden="true">
        <Stack gap="sm">
          <Skeleton className="h-3 w-28 rounded" />
          <Skeleton className="h-8 w-20 rounded" />
        </Stack>
      </Surface>
    );
  }
  const good = delta ? (delta.good ?? delta.direction === "up") : false;
  return (
    <Surface role="group" aria-label={label} className={cn("overflow-hidden", className)}>
      <Stack gap="sm">
        <Inline justify="between" align="start" wrap={false}>
          <Text size="sm" tone="muted" weight="medium">{label}</Text>
          {icon && <IconTile icon={icon} tone={tone} size="sm" />}
        </Inline>
        <Numeral data-testid={valueTestId}>{unavailable ? "—" : (value ?? "—")}</Numeral>
        {(delta || hint || unavailable) && (
          <Inline gap="xs">
            {delta && (
              <Text as="span" size="xs" weight="semibold" tone={good ? "success" : "danger"} className="inline-flex items-center gap-1">
                {delta.direction === "up" ? <TrendingUp className="size-3.5" aria-hidden="true" /> : <TrendingDown className="size-3.5" aria-hidden="true" />}
                {delta.label}
              </Text>
            )}
            {hint && !unavailable && <Text as="span" size="xs" tone="muted">{hint}</Text>}
            {unavailable && <Text as="span" size="xs" tone="warning">{unavailable}</Text>}
          </Inline>
        )}
        {children}
      </Stack>
    </Surface>
  );
}
