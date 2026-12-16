import { Outlet, useLocation } from "react-router-dom";
import UserProfileIcon from "../../components/UserProfile";
import { useAuth } from "../../context/AuthContext";
import type { SidebarNavItem } from "../../components/Sidebar";
import { AppFrame, Breadcrumbs, currentDestination, MobileHeader, SideNav, SignedInAs, TabBar, ThemeToggle, TopBar, groupDestinations } from "../ds";
import { GlobalSearch } from "./GlobalSearch";

export interface ShellNavItem extends SidebarNavItem {
  /** Heading the item sits under in the sidebar. Items without one come first. */
  group?: string;
}

interface NewShellProps {
  items: ShellNavItem[];
  /** Order of the sidebar headings; "" is the group of items without a heading. */
  groupOrder?: string[];
  /** Shown before the page name in the breadcrumb (e.g. "Admin"). */
  sectionLabel?: string;
}

/**
 * The new view's app shell: floating glass sidebar and topbar on desktop, a glass header and a
 * floating tab bar on phones. It only supplies chrome; the page is whatever the route renders
 * into the Outlet, so routes, data and permissions are exactly the classic ones.
 */
export function NewShell({ items, groupOrder, sectionLabel }: NewShellProps) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const current = currentDestination(items, pathname);
  const ordered = groupDestinations(items, groupOrder).flatMap(([, list]) => list);

  return (
    <AppFrame
      sidebar={<SideNav items={items} groupOrder={groupOrder} pathname={pathname} footer={<SignedInAs name={user?.fullName ?? ""} />} />}
      topbar={
        <TopBar
          start={<Breadcrumbs section={sectionLabel} current={current?.label} />}
          end={
            <>
              <GlobalSearch items={items} variant="bar" />
              <ThemeToggle />
              <UserProfileIcon />
            </>
          }
        />
      }
      mobileHeader={
        <MobileHeader
          title={current?.label ?? "HealingARK"}
          end={
            <>
              <GlobalSearch items={items} variant="icon" />
              <ThemeToggle />
              <UserProfileIcon />
            </>
          }
        />
      }
      tabBar={<TabBar items={ordered} pathname={pathname} />}
    >
      <Outlet />
    </AppFrame>
  );
}

export default NewShell;
