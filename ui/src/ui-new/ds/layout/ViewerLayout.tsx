import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Surface } from "../surfaces/Surface";

/**
 * A document beside its discussion, such as a case sheet PDF with its comment threads. On wide
 * screens both columns fill the window and scroll on their own, so the reader never loses their
 * place; on a phone the discussion follows the document.
 */
export function ViewerLayout({
  document,
  documentLabel,
  side,
  sideLabel,
  className,
}: {
  document: ReactNode;
  documentLabel: string;
  side: ReactNode;
  sideLabel: string;
  className?: string;
}) {
  return (
    <div
      data-tour="viewer"
      className={cn(
        "grid min-w-0 gap-5 lg:h-[calc(100dvh-13rem)] lg:min-h-[32rem] lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] lg:grid-rows-[minmax(0,1fr)]",
        className
      )}
    >
      <Surface as="section" aria-label={documentLabel} padding="sm" className="min-w-0 self-start lg:h-full lg:self-stretch lg:overflow-y-auto lg:[scrollbar-gutter:stable]">
        {document}
      </Surface>
      <aside aria-label={sideLabel} className="min-w-0 lg:h-full lg:overflow-y-auto">
        {side}
      </aside>
    </div>
  );
}
