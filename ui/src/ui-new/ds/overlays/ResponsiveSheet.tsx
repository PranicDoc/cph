import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useIsPhone } from "../hooks/useBreakpoint";
import { Inline, Stack } from "../layout/Stack";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Buttons pinned to the bottom: Cancel first, then the main action. */
  footer?: ReactNode;
  /** Centre dialog (default) or a side panel for long forms, on desktop. Phones always get a bottom sheet. */
  placement?: "center" | "side";
  size?: "sm" | "md" | "lg";
};

const widthClass = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" };

/**
 * One overlay for every dialog and form panel: a glass dialog or side panel on desktop, a bottom
 * sheet you can swipe down on phones. Title and description are always announced.
 */
export function ResponsiveSheet({ open, onOpenChange, title, description, children, footer, placement = "center", size = "md" }: SheetProps) {
  const isPhone = useIsPhone();
  const body = (
    <Stack gap="md" className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">
      {children}
    </Stack>
  );
  const foot = footer && (
    <Inline justify="end" gap="xs" className="border-t border-[var(--hl-hair)] px-5 py-3 max-sm:pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 max-sm:[&>*]:flex-1">
      {footer}
    </Inline>
  );

  if (isPhone) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="hlx hl-sheet max-h-[92vh] rounded-t-3xl rounded-b-none border-0 text-[var(--color-text)]">
          <Stack gap="2xs" className="px-5 pt-3 pb-4">
            <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
            {description ? (
              <DrawerDescription className="text-sm text-[var(--color-text-light)]">{description}</DrawerDescription>
            ) : (
              <DrawerDescription className="sr-only">{title}</DrawerDescription>
            )}
          </Stack>
          {body}
          {foot}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "hlx hl-sheet flex max-h-[88vh] flex-col gap-0 border-0 p-0 text-[var(--color-text)] ring-0",
          placement === "side"
            ? "top-3 right-3 bottom-3 left-auto h-auto max-h-none w-[min(560px,calc(100vw-24px))] translate-x-0 translate-y-0 sm:max-w-none data-open:slide-in-from-right-8"
            : widthClass[size]
        )}
      >
        <Stack gap="2xs" className="px-6 pt-6 pr-14 pb-4">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-sm text-[var(--color-text-light)]">{description}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}</DialogDescription>
          )}
        </Stack>
        {body}
        {foot}
      </DialogContent>
    </Dialog>
  );
}
