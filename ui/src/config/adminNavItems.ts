import { Users, Package, Sliders, Database, UserPlus, FileText, ShieldCheck, UserCheck, ClipboardCheck, Ticket } from "lucide-react";
import type { SidebarNavItem } from "../components/Sidebar";

export interface AdminNavItem extends SidebarNavItem {
  /** Admin screens always name the resources that open them (READ on any of them, or `verb`). */
  anyOf: string[];
  /** Sidebar heading in the new view; the classic sidebar ignores it. */
  group?: string;
}

// Order matters: "/admin" opens the first item the user can see.
export const adminNavItems: AdminNavItem[] = [
  // Every healer reads their own credits (shown on Profile); the all-accounts screen needs ADMIN.
  { label: "Accounts", labelKey: "items.accounts",      path: "/admin/accounts",      icon: Users,    anyOf: ["CREDIT_ACCOUNTS"], verb: "ADMIN" },
  { label: "Global Config", labelKey: "items.global_config", path: "/admin/global-config", icon: Sliders,  anyOf: ["GLOBAL_CONFIG"], group: "Content" },
  { label: "Packages", labelKey: "items.packages",      path: "/admin/packages",      icon: Package,  anyOf: ["PACKAGES"] },
  { label: "Coupons", labelKey: "items.coupons",       path: "/admin/coupons",       icon: Ticket,   anyOf: ["PACKAGES"], requiresFeature: "razorpayCheckout", superAdminOnly: true },
  { label: "Master Data", labelKey: "items.master_data",   path: "/admin/master-data",         icon: Database,   anyOf: ["MASTER_DATA_COLORS", "MASTER_DATA_CHAKRAS", "MASTER_DATA_PROTOCOLS"], group: "Content" },
  { label: "Healer Reg.", labelKey: "items.healer_registration",  path: "/admin/healer-registration", icon: UserPlus,   anyOf: ["HEALER_REG"], group: "Access" },
  { label: "Legal Documents", labelKey: "items.legal_documents", path: "/admin/legal-documents", icon: FileText, anyOf: ["LEGAL_DOCUMENTS"], group: "Content" },
  { label: "Roles & Permissions", labelKey: "items.roles", path: "/admin/roles", icon: ShieldCheck, anyOf: ["ROLES"], group: "Access" },
  // SUPADM-only: opened by CREDIT_ACCOUNTS:ADMIN, which only SUPADM holds by default (like Accounts).
  { label: "Reviewer Links", labelKey: "items.reviewer_links", path: "/admin/reviewer-assignments", icon: UserCheck, anyOf: ["CREDIT_ACCOUNTS"], verb: "ADMIN", requiresFeature: "caseReview", group: "Access" },
  { label: "All reviews", labelKey: "items.all_reviews", path: "/admin/all-reviews", icon: ClipboardCheck, anyOf: ["CREDIT_ACCOUNTS"], verb: "ADMIN", requiresFeature: "caseReview", superAdminOnly: true, group: "Reviews" },
];
