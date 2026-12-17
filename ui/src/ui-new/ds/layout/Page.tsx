import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Heading } from "../typography/Heading";
import { Text } from "../typography/Text";
import { Inline, Stack } from "./Stack";

/** Width of the page's content column. */
type PageWidth = "narrow" | "default" | "wide" | "full";
const widthClass: Record<PageWidth, string> = {
  narrow: "max-w-2xl",
  default: "max-w-6xl",
  wide: "max-w-[1440px]",
  full: "max-w-none",
};

/** Root of every screen: sets width, spacing and the page's landmark. */
export function Page({ width = "wide", className, children }: { width?: PageWidth; className?: string; children: ReactNode }) {
  return (
    <Stack as="article" gap="lg" className={cn("hlx mx-auto w-full pb-24 md:pb-10", widthClass[width], className)}>
      {children}
    </Stack>
  );
}

/**
 * Title row of a screen. Actions sit to the right on desktop and wrap under the title on phones.
 * The title is the page's only h1.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Small line above the title, such as breadcrumbs or a step count. */
  eyebrow?: ReactNode;
  actions?: ReactNode;
  /** Pills or facts under the description, such as a status. */
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <Inline as="header" justify="between" align="end" gap="md" className={cn("pt-1", className)} data-tour="page">
      <Stack gap="2xs" className="hl-on-ground min-w-0 flex-1 basis-72">
        {eyebrow}
        <Heading level={1}>{title}</Heading>
        {description && <Text tone="muted">{description}</Text>}
        {meta && <Inline gap="xs" className="pt-1">{meta}</Inline>}
      </Stack>
      {actions && (
        <Inline gap="xs" className="hl-ground-actions max-md:w-full max-md:[&>*]:flex-1" data-tour="page-actions">
          {actions}
        </Inline>
      )}
    </Inline>
  );
}

/** A titled group of content within a page. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <Stack as="section" gap="sm" className={className} aria-labelledby={title && id ? `${id}-title` : undefined} id={id} data-tour={id ? `section-${id}` : undefined}>
      {(title || actions) && (
        <Inline justify="between" align="end" gap="sm" className="px-1">
          <Stack gap="none" className="hl-on-ground min-w-0">
            {title && (
              <Heading level={2} size="sm" id={id ? `${id}-title` : undefined}>
                {title}
              </Heading>
            )}
            {description && <Text size="sm" tone="muted">{description}</Text>}
          </Stack>
          {actions && <Inline gap="xs">{actions}</Inline>}
        </Inline>
      )}
      {children}
    </Stack>
  );
}
