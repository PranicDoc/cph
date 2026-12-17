import { cva } from "class-variance-authority";

/**
 * Healing Ark button look. The base classes centre the label, so a link drawn as a button (LinkButton)
 * lines up exactly like a real button. One primary action per view; secondary for the rest; ghost inside
 * toolbars and rows; danger only for acts that delete or cannot be undone.
 */
export const hlButton = cva(
  "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[10px] font-medium tracking-[-0.005em] outline-none transition-[background,box-shadow,transform,color] focus-visible:ring-2 focus-visible:ring-[var(--hl-ring)] active:translate-y-px disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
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
