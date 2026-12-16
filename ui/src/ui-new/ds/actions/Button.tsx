import type { VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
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
  if (asChild) {
    return (
      <ShadcnButton ref={ref} asChild variant="ghost" className={cn(hlButton({ intent, size, block }), className)} {...rest}>
        {children}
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
      className={cn(hlButton({ intent, size, block }), className)}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : icon}
      {children}
      {!loading && trailingIcon}
    </ShadcnButton>
  );
});
