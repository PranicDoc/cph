import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Inline, Stack } from "../layout/Stack";
import { Text } from "../typography/Text";
import { toneSoft, type Tone } from "../tokens";

const icons: Partial<Record<Tone, ReactNode>> = {
  info: <Info aria-hidden="true" />,
  brand: <Info aria-hidden="true" />,
  success: <CheckCircle2 aria-hidden="true" />,
  warning: <AlertTriangle aria-hidden="true" />,
  danger: <XCircle aria-hidden="true" />,
};

/**
 * A message across the top of a page or card. Danger and warning are announced to screen readers
 * as they appear; info and success are announced politely.
 */
export function Banner({
  tone = "info",
  title,
  children,
  actions,
  className,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const urgent = tone === "danger" || tone === "warning";
  return (
    <Inline
      role={urgent ? "alert" : "status"}
      align="start"
      gap="sm"
      wrap={false}
      className={cn("rounded-2xl px-4 py-3.5 [&>svg]:mt-0.5 [&>svg]:size-[18px] [&>svg]:shrink-0", toneSoft[tone], className)}
    >
      {icons[tone]}
      {/* The message keeps at least 14rem; on a narrow screen the actions move under it rather than
          squeezing it to a word per line or drawing over the title. */}
      <Inline align="center" gap="sm" className="min-w-0 flex-1 gap-y-3">
        <Stack gap="2xs" className="min-w-0 flex-[1_1_14rem]">
          {title && <Text weight="semibold" className="text-inherit">{title}</Text>}
          {children && <Text size="sm" className="text-[var(--color-text)]">{children}</Text>}
        </Stack>
        {actions && <Inline gap="xs" className="max-w-full">{actions}</Inline>}
      </Inline>
    </Inline>
  );
}
