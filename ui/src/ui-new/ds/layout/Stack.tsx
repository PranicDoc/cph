import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { gapClass, type Space } from "../tokens";

type Align = "start" | "center" | "end" | "stretch" | "baseline";
type Justify = "start" | "center" | "end" | "between";

const alignClass: Record<Align, string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
  baseline: "items-baseline",
};
const justifyClass: Record<Justify, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};

type FlexProps = {
  gap?: Space;
  align?: Align;
  justify?: Justify;
  wrap?: boolean;
  /** Semantic element to render, such as "section" or "ul". Defaults to a div. */
  as?: ElementType;
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<"div">, "className" | "children">;

/** Vertical stack with consistent spacing. */
export function Stack({ gap = "md", align = "stretch", justify = "start", wrap, as: Tag = "div", className, ...rest }: FlexProps) {
  return (
    <Tag
      className={cn("flex min-w-0 flex-col", gapClass[gap], alignClass[align], justifyClass[justify], wrap && "flex-wrap", className)}
      {...rest}
    />
  );
}

/** Horizontal row that wraps by default, for toolbars, actions and chips. */
export function Inline({ gap = "xs", align = "center", justify = "start", wrap = true, as: Tag = "div", className, ...rest }: FlexProps) {
  return (
    <Tag
      className={cn("flex min-w-0 flex-row", gapClass[gap], alignClass[align], justifyClass[justify], wrap && "flex-wrap", className)}
      {...rest}
    />
  );
}
