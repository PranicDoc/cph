import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { NavUnreadDot } from "@/components/NavUnreadDot";
import { BrandMark } from "../../components/BrandMark";
import { groupDestinations, isCurrent, navTourId, type NavDestination } from "./types";

/** A plain dot for news of the app's own, such as unread What's new updates. */
export function NewMark({ className = "ml-auto" }: { className?: string }) {
  return <span role="img" aria-label="New" className={`${className} inline-block size-2 shrink-0 rounded-full bg-[var(--color-primary)]`} />;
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
}: {
  items: NavDestination[];
  groupOrder?: string[];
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
            {group && <h2 className="hl-nav-group">{group}</h2>}
            {list.map((item) => (
              <NavItemLink key={item.path} item={item} pathname={pathname} />
            ))}
          </div>
        ))}
      </nav>
      {footer && <div className="hl-side-foot">{footer}</div>}
    </aside>
  );
}

/** Initials and name of the signed-in person, for the sidebar foot. */
export function SignedInAs({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  return (
    <>
      <span className="hl-avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="min-w-0 truncate text-[13.5px] font-semibold">{name}</span>
    </>
  );
}
