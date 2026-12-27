import type { AdminNavItem } from "../config/adminNavItems";
import type { SidebarNavItem } from "../components/Sidebar";

/** GET /api/v1/auth/me/permissions: resource name to the verbs the user holds across all their roles. */
export interface MyPermissions {
  grants: Record<string, string[]>;
  /** Master-data resource to when the user's "unlock shared entries" ends (ISO time). */
  elevations?: Record<string, string>;
  /** The global case-review feature flag; absent or false hides every review surface. */
  caseReviewEnabled?: boolean;
  razorpayCheckoutEnabled?: boolean;
  autoRenewEnabled?: boolean;
  /** Importing old cases from a PDF; absent or false hides it. It also needs the CASE:IMPORT permission. */
  caseImportEnabled?: boolean;
  /** Not from the server: useMyPermissions adds it from the signed-in account's role. */
  superAdmin?: boolean;
}

/** Whether the user holds this verb on this resource. False until the permissions have loaded. */
export function hasPermission(perms: MyPermissions | undefined, resource: string, verb: string): boolean {
  return !!perms?.grants[resource]?.includes(verb);
}

/**
 * A menu item is shown when it needs no permission, or when the user holds its verb (READ unless
 * the item names another) on any of the resources it lists, or the one operation on the one
 * resource named by `requires`. Gated items stay hidden until the
 * permissions have loaded. An item with `requiresFeature` is also hidden while that feature is off,
 * and a `superAdminOnly` item from everyone else.
 */
export function canSeeNavItem(perms: MyPermissions | undefined, item: SidebarNavItem): boolean {
  if (item.requiresFeature === "caseReview" && perms?.caseReviewEnabled !== true) return false;
  if (item.requiresFeature === "razorpayCheckout" && perms?.razorpayCheckoutEnabled !== true) return false;
  if (item.superAdminOnly && perms?.superAdmin !== true) return false;
  if (item.requires) {
    return hasPermission(perms, item.requires.resource, item.requires.operation);
  }
  if (!item.anyOf?.length) return true;
  if (!perms) return false;
  const verb = item.verb ?? "READ";
  return item.anyOf.some((resource) => perms.grants[resource]?.includes(verb));
}

export function visibleNavItems<T extends SidebarNavItem>(perms: MyPermissions | undefined, items: T[]): T[] {
  return items.filter((item) => canSeeNavItem(perms, item));
}

/** Where "/admin" takes the user: the first admin screen they can open, or null when there is none. */
export function firstAdminPath(perms: MyPermissions | undefined, items: AdminNavItem[]): string | null {
  return visibleNavItems(perms, items)[0]?.path ?? null;
}

/** The menu item a path belongs to, including nested pages (e.g. a role's edit page under Roles). */
export function adminItemForPath(pathname: string, items: AdminNavItem[]): AdminNavItem | undefined {
  return items.find((item) => pathname === item.path || pathname.startsWith(item.path + "/"));
}
