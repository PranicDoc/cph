import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Text } from "../typography/Text";

/**
 * The decision row at the end of a screen, such as Approve and Request changes, with a line on
 * what the choice does. On phones it stays at the bottom of the screen, above the tab bar.
 */
export function ActionBar({ note, children, className }: { note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div
      data-tour="action-bar"
      className={cn(
        "hl-glass sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10 flex flex-wrap items-center justify-end gap-3 rounded-2xl px-4 py-3",
        "md:bottom-4",
        className
      )}
    >
      {note && (
        <Text size="sm" tone="muted" className="min-w-[14rem] flex-1">
          {note}
        </Text>
      )}
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
