import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Inline, Stack } from "../layout/Stack";
import { Heading } from "../typography/Heading";
import { Text } from "../typography/Text";
import { IconTile } from "./IconTile";

/** What a list or page shows when there is nothing yet, with the action that fills it. */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  compact,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <Stack align="center" gap="sm" className={cn("mx-auto max-w-sm text-center", compact ? "py-6" : "py-12", className)}>
      {icon && <IconTile icon={icon} size={compact ? "md" : "lg"} />}
      <Heading level={3} size="md">{title}</Heading>
      {description && <Text tone="muted">{description}</Text>}
      {actions && <Inline justify="center" gap="xs" className="pt-1">{actions}</Inline>}
    </Stack>
  );
}
