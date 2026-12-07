import { describe, expect, it } from "vitest";
import { Users } from "lucide-react";
import { adminItemForPath, canSeeNavItem, firstAdminPath, hasPermission, visibleNavItems, type MyPermissions } from "./adminAccess";
import type { AdminNavItem } from "../config/adminNavItems";
import type { SidebarNavItem } from "../components/Sidebar";
import { adminNavItems } from "../config/adminNavItems";

const items: AdminNavItem[] = [
  { label: "Accounts", path: "/admin/accounts", icon: Users, anyOf: ["CREDIT_ACCOUNTS"] },
  { label: "Master Data", path: "/admin/master-data", icon: Users, anyOf: ["MASTER_DATA_COLORS", "MASTER_DATA_CHAKRAS", "MASTER_DATA_PROTOCOLS"] },
  { label: "Roles", path: "/admin/roles", icon: Users, anyOf: ["ROLES"] },
];

const seeder: MyPermissions = { grants: { MASTER_DATA_PROTOCOLS: ["READ", "CREATE"], PATIENT: ["READ"] } };
const everything: MyPermissions = { grants: { CREDIT_ACCOUNTS: ["READ"], MASTER_DATA_COLORS: ["READ"], ROLES: ["READ", "ADMIN"] } };
const healer: MyPermissions = { grants: { PATIENT: ["READ", "CREATE"] } };

describe("hasPermission", () => {
  it("is true only for a verb the user holds on that resource", () => {
    expect(hasPermission(seeder, "MASTER_DATA_PROTOCOLS", "CREATE")).toBe(true);
    expect(hasPermission(seeder, "MASTER_DATA_PROTOCOLS", "DELETE")).toBe(false);
    expect(hasPermission(seeder, "PACKAGES", "READ")).toBe(false);
  });

  it("is false while the permissions are still loading", () => {
    expect(hasPermission(undefined, "PATIENT", "READ")).toBe(false);
  });
});

describe("navigation by permission", () => {
  it("shows an item when any of its resources can be read", () => {
    expect(canSeeNavItem(seeder, items[1])).toBe(true);
    expect(canSeeNavItem(seeder, items[0])).toBe(false);
  });

  it("needs READ, not just some other verb", () => {
    expect(canSeeNavItem({ grants: { ROLES: ["CREATE"] } }, items[2])).toBe(false);
  });

  it("needs the item's own verb when it names one, so reading your own credits does not open Accounts", () => {
    const accounts = { ...items[0], verb: "ADMIN" };
    expect(canSeeNavItem({ grants: { CREDIT_ACCOUNTS: ["READ", "CREATE"] } }, accounts)).toBe(false);
    expect(canSeeNavItem({ grants: { CREDIT_ACCOUNTS: ["READ", "CREATE", "ADMIN"] } }, accounts)).toBe(true);
  });

  it("always shows items that need no permission, and hides gated ones until permissions load", () => {
    const dashboard: SidebarNavItem = { label: "Dashboard", path: "/", icon: Users };
    const patients: SidebarNavItem = { label: "Patients", path: "/patients", icon: Users, anyOf: ["PATIENT"] };
    expect(visibleNavItems(undefined, [dashboard, patients])).toEqual([dashboard]);
    expect(visibleNavItems(healer, [dashboard, patients])).toEqual([dashboard, patients]);
    expect(visibleNavItems({ grants: {} }, [dashboard, patients])).toEqual([dashboard]);
  });

  it("lands on the first admin screen the user can open", () => {
    expect(firstAdminPath(seeder, items)).toBe("/admin/master-data");
    expect(firstAdminPath(everything, items)).toBe("/admin/accounts");
    expect(firstAdminPath(healer, items)).toBeNull();
  });

  it("finds the menu item that owns a nested admin path", () => {
    expect(adminItemForPath("/admin/roles/123/edit", items)?.label).toBe("Roles");
    expect(adminItemForPath("/admin/accounts/HEALER/1/transactions", items)?.label).toBe("Accounts");
    expect(adminItemForPath("/admin", items)).toBeUndefined();
  });

  it("navShowsReviewsOnlyWithCaseReview", () => {
    const reviews: SidebarNavItem = {
      label: "Reviews", path: "/reviews", icon: Users, requires: { resource: "CASE", operation: "REVIEW" },
    };
    expect(canSeeNavItem({ grants: { CASE: ["READ", "UPDATE"] } }, reviews)).toBe(false);
    expect(canSeeNavItem({ grants: { CASE: ["REVIEW"] } }, reviews)).toBe(true);
    expect(canSeeNavItem(undefined, reviews)).toBe(false);
  });
});

describe("navigation by feature flag", () => {
  const reviews: SidebarNavItem = {
    label: "Reviews",
    path: "/reviews",
    icon: Users,
    requires: { resource: "CASE", operation: "REVIEW" },
    requiresFeature: "caseReview",
  };
  const reviewer = { CASE: ["REVIEW"] };

  it("hides a feature item while the flag is off or absent, even for a user holding the permission", () => {
    expect(canSeeNavItem({ grants: reviewer, caseReviewEnabled: false }, reviews)).toBe(false);
    expect(canSeeNavItem({ grants: reviewer }, reviews)).toBe(false);
    expect(canSeeNavItem(undefined, reviews)).toBe(false);
  });

  it("shows it once the flag is on and the user holds the permission", () => {
    expect(canSeeNavItem({ grants: reviewer, caseReviewEnabled: true }, reviews)).toBe(true);
    expect(canSeeNavItem({ grants: { CASE: ["READ"] }, caseReviewEnabled: true }, reviews)).toBe(false);
  });

  it("leaves items without a feature requirement alone", () => {
    const patients: SidebarNavItem = { label: "Patients", path: "/p", icon: Users, anyOf: ["PATIENT"] };
    expect(canSeeNavItem({ grants: { PATIENT: ["READ"] }, caseReviewEnabled: false }, patients)).toBe(true);
  });
});

describe("All reviews nav item", () => {
  const labels = (perms: MyPermissions) => visibleNavItems(perms, adminNavItems).map((i) => i.label);
  const admin: MyPermissions = { grants: { CREDIT_ACCOUNTS: ["READ", "ADMIN"] }, caseReviewEnabled: true };

  it("is shown to a super admin while case review is on", () => {
    expect(labels({ ...admin, superAdmin: true })).toContain("All reviews");
  });

  it("is hidden from anyone else, even with the same grants", () => {
    expect(labels(admin)).not.toContain("All reviews");
    expect(labels({ ...admin, superAdmin: false })).not.toContain("All reviews");
  });

  it("is hidden while case review is off", () => {
    expect(labels({ ...admin, superAdmin: true, caseReviewEnabled: false })).not.toContain("All reviews");
  });
});

describe("Coupons nav item", () => {
  const labels = (perms: MyPermissions) => visibleNavItems(perms, adminNavItems).map((i) => i.label);
  const packages: MyPermissions = { grants: { PACKAGES: ["READ", "CREATE", "UPDATE", "DELETE"] } };

  it("is for the super admin only, whatever another role is granted", () => {
    expect(labels({ ...packages, superAdmin: true, razorpayCheckoutEnabled: true })).toContain("Coupons");
    expect(labels({ ...packages, razorpayCheckoutEnabled: true })).not.toContain("Coupons");
  });

  it("is hidden while razorpay_checkout_enabled is off or absent, even for the super admin", () => {
    expect(labels({ ...packages, superAdmin: true })).not.toContain("Coupons");
    expect(labels({ ...packages, superAdmin: true, razorpayCheckoutEnabled: false })).not.toContain("Coupons");
  });
});
