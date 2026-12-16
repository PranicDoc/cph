import type { VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { cn } from "@/lib/utils";
import { hlButton } from "./buttonVariants";

type LinkButtonProps = VariantProps<typeof hlButton> & {
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  className?: string;
  children: ReactNode;
} & ({ to: LinkProps["to"]; href?: never; replace?: boolean; state?: unknown } | { href: string; to?: never; newTab?: boolean });

/**
 * A link that looks like a button: for navigation (`to`, in the app) or for mail and outside pages
 * (`href`). Use Button for anything that does something on this page.
 */
export function LinkButton({ intent, size, block, icon, trailingIcon, className, children, ...target }: LinkButtonProps) {
  const classes = cn(hlButton({ intent, size, block }), "no-underline", className);
  const body = (
    <>
      {icon && <span aria-hidden="true" className="inline-flex [&_svg]:size-4">{icon}</span>}
      {children}
      {trailingIcon && <span aria-hidden="true" className="inline-flex [&_svg]:size-4">{trailingIcon}</span>}
    </>
  );
  if ("href" in target && target.href !== undefined) {
    const external = "newTab" in target && target.newTab;
    return (
      <a href={target.href} className={classes} data-intent={intent ?? "secondary"} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
        {body}
      </a>
    );
  }
  const { to, replace, state } = target as { to: LinkProps["to"]; replace?: boolean; state?: unknown };
  return (
    <Link to={to} replace={replace} state={state} className={classes} data-intent={intent ?? "secondary"}>
      {body}
    </Link>
  );
}
