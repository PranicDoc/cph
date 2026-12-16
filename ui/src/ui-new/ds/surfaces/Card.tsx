import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Heading } from "../typography/Heading";
import { Text } from "../typography/Text";
import { Inline, Stack } from "../layout/Stack";
import { Surface, type SurfaceProps } from "./Surface";

type CardProps = Omit<SurfaceProps, "title"> & {
  title?: ReactNode;
  description?: ReactNode;
  /** Icon tile to the left of the title. */
  icon?: ReactNode;
  /** Buttons or a menu at the right of the header. */
  actions?: ReactNode;
  /** Row of actions under the body, separated by a hairline. */
  footer?: ReactNode;
  /** Heading level for the title, to keep the page outline right. Defaults to 3. */
  titleLevel?: 2 | 3 | 4;
  /** Body without its own padding, for tables and lists that run to the card's edges. */
  flush?: boolean;
  children?: ReactNode;
};

/** A titled panel. Pass children for the body; title, actions and footer are optional slots. */
export function Card({ title, description, icon, actions, footer, titleLevel = 3, flush, padding = "lg", className, children, ...rest }: CardProps) {
  const hasHeader = title || description || actions;
  return (
    <Surface padding="none" className={cn("flex flex-col overflow-hidden", className)} {...rest}>
      {hasHeader && (
        <Inline justify="between" align="start" gap="sm" wrap={false} className={cn("px-5 pt-5 sm:px-6", !children && !footer && "pb-5")}>
          <Inline gap="sm" align="start" wrap={false} className="min-w-0">
            {icon}
            <Stack gap="2xs" className="min-w-0">
              {title && (
                <Heading level={titleLevel} size="md">
                  {title}
                </Heading>
              )}
              {description && <Text size="sm" tone="muted">{description}</Text>}
            </Stack>
          </Inline>
          {actions && <Inline gap="xs" wrap={false} className="shrink-0">{actions}</Inline>}
        </Inline>
      )}
      {children !== undefined && (
        <Stack gap="md" className={cn(flush ? "pt-3" : padding === "none" ? "" : "px-5 pb-5 sm:px-6", hasHeader && !flush && "pt-4", !hasHeader && !flush && "pt-5")}>
          {children}
        </Stack>
      )}
      {footer && (
        <Inline justify="end" gap="xs" className="mt-auto border-t border-[var(--hl-hair)] px-5 py-3 sm:px-6">
          {footer}
        </Inline>
      )}
    </Surface>
  );
}
