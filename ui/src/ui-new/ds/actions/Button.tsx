import type { VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Slot } from "radix-ui";
import { Button as ShadcnButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { hlButton } from "./buttonVariants";

export type ButtonProps = VariantProps<typeof hlButton> & {
  /** Icon before the label. */
  icon?: ReactNode;
  /** Icon after the label, such as a chevron. */
  trailingIcon?: ReactNode;
  /** Shows a spinner, keeps the width and blocks clicks. */
  loading?: boolean;
  /** Render the child element (such as a router Link) with button styling. */
  asChild?: boolean;
} & Omit<ComponentPropsWithoutRef<"button">, "color">;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { intent, size, block, icon, trailingIcon, loading, asChild, disabled, type = "button", className, children, ...rest },
  ref
) {
  // A form's submit button is its main action, so it is primary unless the screen says otherwise.
  const look = intent ?? (type === "submit" ? "primary" : undefined);
  if (asChild) {
    // Slottable keeps the icon inside the child element (such as a router Link) beside its label.
    return (
      <ShadcnButton ref={ref} asChild variant="ghost" className={cn(hlButton({ intent: look, size, block }), className)} {...rest}>
        {[
          icon ? (
            <span key="icon" aria-hidden="true" className="inline-flex">
              {icon}
            </span>
          ) : null,
          <Slot.Slottable key="label">{children}</Slot.Slottable>,
          trailingIcon ? (
            <span key="trailing" aria-hidden="true" className="inline-flex">
              {trailingIcon}
            </span>
          ) : null,
        ]}
      </ShadcnButton>
    );
  }
  return (
    <ShadcnButton
      ref={ref}
      type={type}
      variant="ghost"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(hlButton({ intent: look, size, block }), className)}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : icon}
      {children}
      {!loading && trailingIcon}
    </ShadcnButton>
  );
});
