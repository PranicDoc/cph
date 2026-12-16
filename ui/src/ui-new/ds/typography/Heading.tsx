import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

type Level = 1 | 2 | 3 | 4;
type Size = "xl" | "lg" | "md" | "sm" | "xs";

/** Default visual size per level; pass size to decouple look from document outline. */
const defaultSize: Record<Level, Size> = { 1: "xl", 2: "lg", 3: "md", 4: "sm" };

const sizeClass: Record<Size, string> = {
  xl: "text-2xl md:text-[28px] leading-tight font-semibold tracking-[-0.02em]",
  lg: "text-xl leading-snug font-semibold tracking-[-0.015em]",
  md: "text-base leading-snug font-semibold",
  sm: "text-[13px] leading-5 font-semibold uppercase tracking-[0.06em] text-[var(--color-text-light)]",
  xs: "text-xs leading-4 font-semibold uppercase tracking-[0.08em] text-[var(--color-text-light)]",
};

/** Headings keep the outline correct (h1 to h4) while size sets the look. */
export function Heading({
  level,
  size,
  className,
  ...rest
}: { level: Level; size?: Size } & ComponentPropsWithoutRef<"h1">) {
  const Tag = `h${level}` as const;
  return <Tag className={cn("m-0 text-[var(--color-text)]", sizeClass[size ?? defaultSize[level]], className)} {...rest} />;
}
