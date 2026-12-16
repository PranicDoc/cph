import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "@/lib/utils";
import { gapClass, type Space } from "../tokens";

type GridProps = {
  /**
   * Smallest width a column may shrink to before the grid drops a column. The grid fills the row
   * with as many columns as fit, so one value works from phone to wide desktop.
   */
  minColumn?: "xs" | "sm" | "md" | "lg";
  /** Fixed column count from the md breakpoint up (one column on phones). Overrides minColumn. */
  columns?: 2 | 3 | 4;
  gap?: Space;
  as?: ElementType;
} & ComponentPropsWithoutRef<"div">;

const minClass = {
  xs: "grid-cols-[repeat(auto-fill,minmax(min(100%,140px),1fr))]",
  sm: "grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))]",
  md: "grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))]",
  lg: "grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))]",
} as const;

const fixedClass = {
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-2 xl:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
} as const;

/** Responsive grid for cards, stats and form rows. */
export function Grid({ minColumn = "sm", columns, gap = "md", as: Tag = "div", className, ...rest }: GridProps) {
  return <Tag className={cn("grid min-w-0", columns ? fixedClass[columns] : minClass[minColumn], gapClass[gap], className)} {...rest} />;
}
