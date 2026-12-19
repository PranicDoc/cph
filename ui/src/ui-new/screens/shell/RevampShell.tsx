import { Compass, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "@/components/language/LanguageSwitcher";
import { useNavGroupLabel, useTranslatedNavItems } from "@/i18n/useNavLabels";
import { UpgradePlanDialog } from "@/components/UpgradePlanDialog";
import { useCreditAccount } from "@/hooks/useCreditAccount";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { usePendingReports } from "@/hooks/usePendingReports";
import UserProfileIcon from "@/components/UserProfile";
import { useAuth } from "@/context/AuthContext";
import type { SidebarNavItem } from "@/components/Sidebar";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { visibleNavItems } from "@/lib/adminAccess";
import { healerNavItems } from "@/config/healerNavItems";
import { adminNavItems } from "@/config/adminNavItems";
import { AppFrame, Breadcrumbs, currentDestination, IconButton, MobileHeader, SideNav, SidePlanCard, SignedInAs, TabBar, ThemeToggle, TopBar, TourTarget, groupDestinations, type NavDestination } from "@/ui-new/ds";
import { useTours } from "@/ui-new/tours/context";
import { TourProvider } from "@/ui-new/tours/TourProvider";
import { hasUnreadWhatsNew } from "@/ui-new/tours/whatsNew";
import { GlobalSearch } from "@/ui-new/shell/GlobalSearch";
import { planTimeLeft, roleLabel } from "./shellFacts";

interface ShellNavItem extends SidebarNavItem {
  /** Heading the item sits under in the sidebar. Items without one come first. */
  group?: string;
  /** Shows a dot for something new behind the item. */
  newMark?: boolean;
  count?: NavDestination["count"];
}

/** Replays the tour of the screen on show; hidden on screens without one. */
function TourHelpButton() {
  const tours = useTours();
  const tour = tours?.currentTour;
  if (!tour) return null;
  return (
    <TourTarget id="tour-help" inline>
      <IconButton label={`Show the ${tour.title} tour`} icon={<Compass />} onClick={() => tours.startTour(tour.id)} />
    </TourTarget>
  );
}

/** The topbar's search, tour, theme and account buttons, each marked for the tours. */
function HeaderTools({ items, variant }: { items: ShellNavItem[]; variant: "bar" | "icon" }) {
  return (
    <>
      <TourTarget id="global-search" inline>
        <GlobalSearch items={items} variant={variant} />
      </TourTarget>
      <TourHelpButton />
      <LanguageSwitcher variant="icon" />
      <ThemeToggle />
      <TourTarget id="account-menu" inline>
        <UserProfileIcon />
      </TourTarget>
    </>
  );
}

interface RevampShellProps {
  items: ShellNavItem[];
  /** Order of the sidebar headings; "" is the group of items without a heading. */
  groupOrder?: string[];
  /** Shown before the page name in the breadcrumb (e.g. "Admin"). */
  sectionLabel?: string;
  /** Shown in the sidebar above the signed-in person, such as the healer's plan. */
  sidebarExtra?: ReactNode;
}

/**
 * The new view's app shell: floating glass sidebar and topbar on desktop, a glass header and a
 * floating tab bar on phones. It only supplies chrome; the page is whatever the route renders
 * into the Outlet, so routes, data and permissions are exactly the classic ones.
 */
function RevampShell({ items: rawItems, groupOrder, sectionLabel, sidebarExtra }: RevampShellProps) {
  const items = useTranslatedNavItems(rawItems);
  const groupLabel = useNavGroupLabel();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const current = currentDestination(items, pathname);
  const ordered = groupDestinations(items, groupOrder).flatMap(([, list]) => list);

  return (
    <AppFrame
      sidebar={
        <SideNav
          items={items}
          groupOrder={groupOrder}
          groupLabel={groupLabel}
          pathname={pathname}
          footer={
            <>
              {sidebarExtra}
              <SignedInAs name={user?.fullName ?? ""} role={roleLabel(user?.role)} />
            </>
          }
        />
      }
      topbar={
        <TopBar
          start={<Breadcrumbs section={sectionLabel} current={current?.label} />}
          end={<HeaderTools items={items} variant="bar" />}
        />
      }
      mobileHeader={
        <MobileHeader
          title={current?.label ?? "HealingARK"}
          end={<HeaderTools items={items} variant="icon" />}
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
  return (
    <TourProvider area="healer">
      <HealerShellWithUpdates />
    </TourProvider>
  );
}

/** The healer's plan in the sidebar, with a way to top up or change it. */
function HealerPlanCard() {
  const { user } = useAuth();
  const { data: account } = useCreditAccount();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  if (!account) return null;
  const credits = account.free_balance + account.paid_balance;
  const { daysLeft, periodLeft } = planTimeLeft(account.plan_expires_at, account.plan_cycle);
  const free = !account.plan_tier || account.plan_tier.toUpperCase() === "FREE";
  return (
    <>
      <SidePlanCard
        plan={`${(account.plan_tier || "Free").toUpperCase()} plan`}
        daysLeft={daysLeft}
        credits={credits}
        periodLeft={periodLeft}
        actionLabel={free ? "Upgrade plan" : "Top up credits"}
        onAction={() => setUpgradeOpen(true)}
      />
      <UpgradePlanDialog open={upgradeOpen} onOpenChange={setUpgradeOpen} ownerId={user?.id ?? ""} />
    </>
  );
}

/** Totals beside Patients and PDFs, as in the mockup: active patients, and closed cases still without a PDF. */
function useNavCounts(): Record<string, NavDestination["count"]> {
  const { user } = useAuth();
  const summary = useDashboardSummary();
  const pending = usePendingReports(user?.id ?? "", "", 0);
  const patients = summary.data?.activePatients;
  const reports = pending.data?.totalElements;
  return {
    "/patients": patients != null ? { value: patients, label: `${patients} active patients` } : undefined,
    "/pdf-list": reports ? { value: reports, label: `${reports} closed ${reports === 1 ? "case needs" : "cases need"} a PDF`, tone: "attention" } : undefined,
  };
}

/** The healer nav plus What's new, which carries a dot until its newest update has been read. */
function HealerShellWithUpdates() {
  const { data: permissions } = useMyPermissions();
  const tours = useTours();
  const counts = useNavCounts();
  const unread = hasUnreadWhatsNew(tours?.state.whatsNewRead);
  const items: ShellNavItem[] = [
    ...visibleNavItems(permissions, healerNavItems).map((item) => ({ ...item, count: counts[item.path] })),
    { label: "What's new", labelKey: "items.whats_new", path: "/whats-new", icon: Sparkles, newMark: unread },
  ];
  return <RevampShell items={items} sidebarExtra={<HealerPlanCard />} />;
}

const ADMIN_GROUP_ORDER = ["", "Access", "Content"];

/** The revamped chrome for the admin app (routes under "/admin"). */
export function RevampAdminShell() {
  const { t } = useTranslation("nav");
  const { data: permissions } = useMyPermissions();
  return (
    <TourProvider area="admin">
      <RevampShell items={visibleNavItems(permissions, adminNavItems)} groupOrder={ADMIN_GROUP_ORDER} sectionLabel={t("admin_section")} />
    </TourProvider>
  );
}
