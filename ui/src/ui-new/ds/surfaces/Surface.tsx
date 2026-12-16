import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "@/lib/utils";
import { paddingClass, type Space } from "../tokens";

/**
 * Material per DESIGN.md: glass for navigation and floating layers, solid for data, sheet for
 * dialogs. The hl-* classes fall back to opaque fills where blur is unsupported or the user asks
 * for less transparency.
 */
const surface = cva("relative min-w-0 text-[var(--color-text)]", {
  variants: {
    material: {
      solid: "hl-surface rounded-2xl",
      glass: "hl-glass rounded-2xl",
      sheet: "hl-sheet rounded-3xl",
      inset: "rounded-xl bg-[var(--hl-field)] ring-1 ring-inset ring-[var(--hl-hair)]",
      outline: "rounded-2xl ring-1 ring-inset ring-[var(--hl-hair-strong)]",
    },
    interactive: {
      true: "cursor-pointer transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-px hover:ring-1 hover:ring-[var(--hl-hair-strong)] focus-within:ring-2 focus-within:ring-[var(--hl-ring)]",
      false: "",
    },
  },
  defaultVariants: { material: "solid", interactive: false },
});

export type SurfaceProps = VariantProps<typeof surface> & {
  padding?: Space;
  as?: ElementType;
} & ComponentPropsWithoutRef<"div">;

/** The base panel every card, sheet and tile is drawn on. */
export function Surface({ material, interactive, padding = "lg", as: Tag = "div", className, ...rest }: SurfaceProps) {
  return <Tag className={cn(surface({ material, interactive }), paddingClass[padding], className)} {...rest} />;
}
