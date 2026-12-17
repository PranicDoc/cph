import type { LucideIcon } from "lucide-react";

/** One destination in the app's navigation. */
export type NavDestination = {
  label: string;
  path: string;
  icon: LucideIcon;
  /** Current only on an exact path match (used for "/"). */
  exact?: boolean;
  /** Sidebar heading the item sits under; items without one come first. */
  group?: string;
  /** Shows the "new activity" dot. */
  unreadDot?: boolean;
  /** Shows a "New" dot of its own, such as unread What's new updates. */
  newMark?: boolean;
  /**
   * A number at the end of the row, such as how many patients there are. "attention" draws it as an
   * amber badge for work waiting, such as reports still to generate. The label is read out with it.
   */
  count?: { value: number; label: string; tone?: "muted" | "attention" };
};

/** The tour mark of a destination, such as "nav-patients" or "nav-home" for "/". */
export function navTourId(path: string): string {
  return `nav-${path.replace(/^\/+|\/+$/g, "").replace(/\//g, "-") || "home"}`;
}

export function isCurrent(item: NavDestination, pathname: string): boolean {
  return item.exact ? pathname === item.path : pathname.startsWith(item.path);
}

/** The most specific destination that matches the path. */
export function currentDestination<T extends NavDestination>(items: T[], pathname: string): T | undefined {
  return items.filter((i) => isCurrent(i, pathname)).sort((a, b) => b.path.length - a.path.length)[0];
}

export function groupDestinations<T extends NavDestination>(items: T[], order: string[] = [""]): [string, T[]][] {
  const byGroup = new Map<string, T[]>();
  for (const item of items) {
    const key = item.group ?? "";
    byGroup.set(key, [...(byGroup.get(key) ?? []), item]);
  }
  const keys = [...order.filter((k) => byGroup.has(k)), ...[...byGroup.keys()].filter((k) => !order.includes(k))];
  return keys.map((k) => [k, byGroup.get(k)!]);
}
