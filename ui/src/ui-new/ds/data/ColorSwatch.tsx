import { cn } from "@/lib/utils";

/** A round sample of a colour, such as a prana colour's shade. Decorative unless given a label. */
export function ColorSwatch({ hex, label, size = "md", className }: { hex?: string | null; label?: string; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "inline-block shrink-0 rounded-full ring-1 ring-inset ring-[var(--hl-hair-strong)] shadow-[0_1px_2px_rgba(0,0,0,.12)]",
        size === "md" ? "size-5" : "size-3.5",
        className
      )}
      style={{ backgroundColor: hex || "#ccc" }}
    />
  );
}
