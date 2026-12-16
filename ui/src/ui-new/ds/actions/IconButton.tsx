import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Button as ShadcnButton } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type IconButtonProps = {
  /** Spoken name and tooltip. Required: an icon alone has no name. */
  label: string;
  icon: ReactNode;
  intent?: "ghost" | "secondary" | "danger";
  size?: "sm" | "md";
  /** Show the label as a tooltip on hover and focus. On by default. */
  tooltip?: boolean;
} & Omit<ComponentPropsWithoutRef<"button">, "children">;

const intentClass = {
  ghost: "bg-transparent text-[var(--color-text-light)] hover:bg-[var(--hl-primary-soft)] hover:text-[var(--color-text)]",
  secondary: "bg-[var(--hl-field)] ring-1 ring-inset ring-[var(--hl-hair-strong)] text-[var(--color-text)] hover:bg-[var(--hl-primary-soft)]",
  danger: "bg-transparent text-[var(--color-danger)] hover:bg-[color-mix(in_oklab,var(--color-danger)_14%,transparent)]",
};

/** Square button with only an icon; always has a name and, by default, a tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, intent = "ghost", size = "md", tooltip = true, type = "button", className, ...rest },
  ref
) {
  const button = (
    <ShadcnButton
      ref={ref}
      type={type}
      variant="ghost"
      aria-label={label}
      className={cn(
        "rounded-[10px] p-0 [&_svg]:size-[18px]",
        size === "md" ? "size-10" : "size-8 [&_svg]:size-4",
        intentClass[intent],
        className
      )}
      {...rest}
    >
      {icon}
    </ShadcnButton>
  );
  if (!tooltip) return button;
  // Each tooltip carries its own provider so IconButton works in any tree, shell or not.
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
});
