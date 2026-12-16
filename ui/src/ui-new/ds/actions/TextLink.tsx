import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { cn } from "@/lib/utils";

/** An in-app link that reads as a link: brand colour, underline on hover. */
export function TextLink({ to, children, weight = "medium", className, ...rest }: { to: LinkProps["to"]; children: ReactNode; weight?: "medium" | "semibold"; className?: string } & Omit<LinkProps, "to" | "className">) {
  return (
    <Link
      to={to}
      className={cn(
        "rounded text-[var(--hl-accent-text)] underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-[var(--hl-ring)] focus-visible:outline-none",
        weight === "semibold" ? "font-semibold" : "font-medium",
        className
      )}
      {...rest}
    >
      {children}
    </Link>
  );
}
