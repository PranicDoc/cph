import { BrandMark } from "@/ui-new/components/BrandMark";
import { cn } from "@/lib/utils";

/** The HealingARK mark with its name, for headers and sign-in screens. */
export function BrandLogo({ size = "md", tone = "default", className }: { size?: "sm" | "md" | "lg"; tone?: "default" | "inverse"; className?: string }) {
  const px = size === "sm" ? 24 : size === "lg" ? 40 : 32;
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark size={px} />
      <span
        className={cn(
          "font-semibold tracking-[-0.01em]",
          size === "lg" ? "text-xl" : "text-base",
          tone === "inverse" ? "text-white" : "text-[var(--color-text)]"
        )}
      >
        HealingARK
      </span>
    </span>
  );
}
