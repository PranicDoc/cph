import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Button as ShadcnButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Healing Ark button on top of shadcn's. One primary action per view; secondary for the rest;
 * ghost inside toolbars and rows; danger only for acts that delete or cannot be undone.
 */
export const hlButton = cva(
  "rounded-[10px] font-medium tracking-[-0.005em] transition-[background,box-shadow,transform,color] active:translate-y-px disabled:opacity-55 [&_svg]:size-4",
  {
    variants: {
      intent: {
        primary:
          "bg-[linear-gradient(180deg,var(--color-primary-light),var(--color-primary))] text-white shadow-[0_1px_0_rgba(255,255,255,.22)_inset,0_6px_18px_color-mix(in_oklab,var(--color-primary)_38%,transparent)] hover:brightness-110",
        secondary:
          "bg-[var(--hl-field)] text-[var(--color-text)] ring-1 ring-inset ring-[var(--hl-hair-strong)] hover:bg-[var(--hl-primary-soft)]",
        ghost: "bg-transparent text-[var(--color-text)] hover:bg-[var(--hl-primary-soft)]",
        danger: "bg-[var(--color-danger)] text-white hover:brightness-110",
        "danger-soft":
          "bg-[color-mix(in_oklab,var(--color-danger)_14%,transparent)] text-[var(--color-danger)] hover:bg-[color-mix(in_oklab,var(--color-danger)_22%,transparent)]",
        link: "h-auto bg-transparent px-0 text-[var(--hl-accent-text)] underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 gap-1.5 px-3 text-[13px]",
        md: "h-10 gap-2 px-4 text-sm",
        lg: "h-12 gap-2 px-5 text-[15px]",
      },
      block: { true: "w-full", false: "" },
    },
    defaultVariants: { intent: "secondary", size: "md", block: false },
  }
);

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
