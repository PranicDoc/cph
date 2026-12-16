import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "@/lib/utils";

type TextTone = "default" | "muted" | "brand" | "success" | "warning" | "danger" | "inverse";
type TextSize = "xs" | "sm" | "md" | "lg";
type Weight = "regular" | "medium" | "semibold";

const toneClass: Record<TextTone, string> = {
  default: "text-[var(--color-text)]",
  muted: "text-[var(--color-text-light)]",
  brand: "text-[var(--hl-accent-text)]",
  success: "text-[var(--color-success)]",
  warning: "text-[var(--color-warning)]",
  danger: "text-[var(--color-danger)]",
  inverse: "text-white",
};
const sizeClass: Record<TextSize, string> = {
  xs: "text-xs leading-4",
  sm: "text-[13px] leading-5",
  md: "text-sm leading-[1.55]",
  lg: "text-base leading-relaxed",
};
const weightClass: Record<Weight, string> = { regular: "font-normal", medium: "font-medium", semibold: "font-semibold" };

export type TextProps = {
  tone?: TextTone;
  size?: TextSize;
  weight?: Weight;
  /** Cut to one line with an ellipsis. */
  truncate?: boolean;
  /** Tabular figures, for numbers that line up in columns. */
  numeric?: boolean;
  /** Defaults to a paragraph; use "span" inline and "div" around block content. */
  as?: ElementType;
} & ComponentPropsWithoutRef<"p">;

/** Body text. Every string on a page goes through Text, Heading or a component that owns it. */
export function Text({ tone = "default", size = "md", weight = "regular", truncate, numeric, as: Tag = "p", className, ...rest }: TextProps) {
  return (
    <Tag
      className={cn(
        "m-0",
        toneClass[tone],
        sizeClass[size],
        weightClass[weight],
        truncate && "truncate",
        numeric && "tabular-nums",
        className
      )}
      {...rest}
    />
  );
}

/** A large figure for stats and totals. */
export function Numeral({ className, ...rest }: ComponentPropsWithoutRef<"span">) {
  return (
    <span
      className={cn("block text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--color-text)]", className)}
      {...rest}
    />
  );
}
