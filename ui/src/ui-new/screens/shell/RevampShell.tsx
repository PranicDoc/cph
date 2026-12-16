import { Outlet, useLocation } from "react-router-dom";
import UserProfileIcon from "@/components/UserProfile";
import { useAuth } from "@/context/AuthContext";
import type { SidebarNavItem } from "@/components/Sidebar";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { visibleNavItems } from "@/lib/adminAccess";
import { healerNavItems } from "@/config/healerNavItems";
import { adminNavItems } from "@/config/adminNavItems";
import { AppFrame, Breadcrumbs, currentDestination, MobileHeader, SideNav, SignedInAs, TabBar, ThemeToggle, TopBar, groupDestinations } from "@/ui-new/ds";
import { GlobalSearch } from "@/ui-new/shell/GlobalSearch";

interface ShellNavItem extends SidebarNavItem {
  /** Heading the item sits under in the sidebar. Items without one come first. */
  group?: string;
}

interface RevampShellProps {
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
function RevampShell({ items, groupOrder, sectionLabel }: RevampShellProps) {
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


/** The revamped chrome for the healer app (routes under "/"). */
export function RevampHealerShell() {
  const { data: permissions } = useMyPermissions();
  return <RevampShell items={visibleNavItems(permissions, healerNavItems)} />;
}

const ADMIN_GROUP_ORDER = ["", "Access", "Content"];

/** The revamped chrome for the admin app (routes under "/admin"). */
export function RevampAdminShell() {
  const { data: permissions } = useMyPermissions();
  return <RevampShell items={visibleNavItems(permissions, adminNavItems)} groupOrder={ADMIN_GROUP_ORDER} sectionLabel="Admin" />;
}
