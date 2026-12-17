import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { NavUnreadDot } from "@/components/NavUnreadDot";
import { cn } from "@/lib/utils";
import { ResponsiveSheet } from "../overlays/ResponsiveSheet";
import { Stack } from "../layout/Stack";
import { NavItemLink, NewMark } from "./SideNav";
import { isCurrent, navTourId, type NavDestination } from "./types";

const MAX_TABS = 5;

/** Floating phone tab bar. Past five destinations the last tab becomes "More", which opens a sheet. */
export function TabBar({ items, pathname }: { items: NavDestination[]; pathname: string }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const needsMore = items.length > MAX_TABS;
  const tabs = needsMore ? items.slice(0, MAX_TABS - 1) : items;
  const rest = needsMore ? items.slice(MAX_TABS - 1) : [];
  const restActive = rest.some((i) => isCurrent(i, pathname));

  return (
    <>
      <nav aria-label="Main" className="hl-mtabs hl-glass flex md:hidden" data-tour="nav">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.path} to={item.path} aria-current={isCurrent(item, pathname) ? "page" : undefined} className="hl-mtab relative" data-tour={navTourId(item.path)}>
              <Icon className="size-[18px]" aria-hidden="true" />
              <span>{item.label}</span>
              {item.unreadDot && <NavUnreadDot className="absolute top-1.5 right-3 ml-0" />}
              {item.newMark && !item.unreadDot && <NewMark className="absolute top-1.5 right-3" />}
              {item.count?.tone === "attention" && item.count.value > 0 && (
                <span className="hl-tab-badge">
                  <span aria-hidden="true">{item.count.value}</span>
                  <span className="sr-only">, {item.count.label}</span>
                </span>
              )}
            </Link>
          );
        })}
        {needsMore && (
          <button type="button" className={cn("hl-mtab relative", restActive && "is-active")} aria-haspopup="dialog" onClick={() => setMoreOpen(true)} data-tour="nav-more">
            <Ellipsis className="size-[18px]" aria-hidden="true" />
            <span>More</span>
            {rest.some((i) => i.unreadDot) && <NavUnreadDot className="absolute top-1.5 right-3 ml-0" />}
            {rest.some((i) => i.newMark) && <NewMark className="absolute top-1.5 right-3" />}
          </button>
        )}
      </nav>
      {needsMore && (
        <ResponsiveSheet open={moreOpen} onOpenChange={setMoreOpen} title="More" size="sm">
          <Stack as="nav" aria-label="More" gap="2xs">
            {rest.map((item) => (
              <NavItemLink key={item.path} item={item} pathname={pathname} onNavigate={() => setMoreOpen(false)} />
            ))}
          </Stack>
        </ResponsiveSheet>
      )}
    </>
  );
}
