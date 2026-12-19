import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import { NavUnreadDot } from "@/components/NavUnreadDot";
import { BrandMark } from "../../components/BrandMark";
import { groupDestinations, isCurrent, navTourId, type NavDestination } from "./types";

/** A plain dot for news of the app's own, such as unread What's new updates. */
export function NewMark({ className = "ml-auto" }: { className?: string }) {
  return <span role="img" aria-label="New" className={`${className} inline-block size-2 shrink-0 rounded-full bg-[var(--color-primary)]`} />;
}

/** The number at the end of a nav row: plain for a total, an amber badge for work waiting. */
export function NavCount({ count }: { count: NonNullable<NavDestination["count"]> }) {
  const attention = count.tone === "attention";
  return (
    <span className={`ml-auto ${attention ? "hl-nav-badge" : "hl-nav-count"}`}>
      <span aria-hidden="true">{count.value.toLocaleString()}</span>
      <span className="sr-only">, {count.label}</span>
    </span>
  );
}

/** A destination link, used in the sidebar and the More sheet. */
export function NavItemLink({ item, pathname, onNavigate }: { item: NavDestination; pathname: string; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link to={item.path} onClick={onNavigate} aria-current={isCurrent(item, pathname) ? "page" : undefined} className="hl-nav" data-tour={navTourId(item.path)}>
      <Icon className="size-[18px]" aria-hidden="true" />
      {item.label}
      {item.unreadDot && <NavUnreadDot />}
      {item.newMark && <NewMark />}
      {item.count && <NavCount count={item.count} />}
    </Link>
  );
}

/** Desktop sidebar: brand, grouped destinations and the signed-in person at the foot. */
export function SideNav({
  items,
  groupOrder,
  pathname,
  footer,
  homePath = "/",
  groupLabel = (group) => group,
}: {
  items: NavDestination[];
  groupOrder?: string[];
  /** Shows a heading in the reader's language; headings stay as given without it. */
  groupLabel?: (group: string) => string;
  pathname: string;
  footer?: ReactNode;
  homePath?: string;
}) {
  return (
    <aside className="hl-side hidden md:flex">
      <Link to={homePath} className="hl-brand">
        <BrandMark />
        <span>HealingARK</span>
      </Link>
      <nav aria-label="Sidebar" className="flex flex-col gap-1" data-tour="nav">
        {groupDestinations(items, groupOrder).map(([group, list]) => (
          <div key={group || "main"} className="flex flex-col gap-1">
            {group && <h2 className="hl-nav-group">{groupLabel(group)}</h2>}
            {list.map((item) => (
              <NavItemLink key={item.path} item={item} pathname={pathname} />
            ))}
          </div>
        ))}
      </nav>
      {footer && <div className="hl-side-foot-wrap">{footer}</div>}
    </aside>
  );
}

/** Name and role of the signed-in person, beside a plain person icon, for the sidebar foot. */
export function SignedInAs({ name, role }: { name: string; role?: string }) {
  return (
    <span className="hl-side-user">
      <span className="hl-avatar" aria-hidden="true">
        <UserRound className="size-[18px]" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13.5px] font-semibold">{name}</span>
        {role && <span className="truncate text-[12.5px] opacity-75">{role}</span>}
      </span>
    </span>
  );
}

/**
 * The plan box above the signed-in person: plan name, days left, credits and one action, such as
 * topping up. The bar shows how much of the plan's period is left.
 */
export function SidePlanCard({
  plan,
  daysLeft,
  credits,
  periodLeft,
  actionLabel,
  onAction,
}: {
  plan: string;
  /** Such as "29 days left"; left out when the plan has no end. */
  daysLeft?: string;
  credits: number | null;
  /** Share of the plan's period still to run, from 0 to 1. */
  periodLeft?: number;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <section aria-label="Your plan" className="hl-plan-card">
      <span className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="font-semibold">{plan}</span>
        {daysLeft && <span className="opacity-75">{daysLeft}</span>}
      </span>
      <span className="text-[22px] leading-tight font-semibold tabular-nums">
        {credits == null ? "—" : credits.toLocaleString()} <span className="text-[13px] font-medium opacity-75">credits</span>
      </span>
      {periodLeft != null && (
        <span
          role="progressbar"
          aria-label="Plan period left"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(periodLeft * 100)}
          className="hl-plan-bar"
        >
          <span style={{ width: `${Math.max(0, Math.min(1, periodLeft)) * 100}%` }} />
        </span>
      )}
      <button type="button" onClick={onAction} className="hl-plan-action">
        {actionLabel}
      </button>
    </section>
  );
}
