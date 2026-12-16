import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { toneSoft, type Tone } from "../tokens";

/** Rounded square holding an icon, used in card headers, list rows and empty states. Decorative. */
export function IconTile({ icon, tone = "brand", size = "md", className }: { icon: ReactNode; tone?: Tone; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 place-items-center",
        size === "sm" && "size-8 rounded-[9px] [&_svg]:size-4",
        size === "md" && "size-10 rounded-xl [&_svg]:size-5",
        size === "lg" && "size-14 rounded-2xl [&_svg]:size-7",
        toneSoft[tone],
        className
      )}
    >
      {icon}
    </span>
  );
}
