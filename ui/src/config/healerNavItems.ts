import { LayoutDashboard, Users, FileText, User, ClipboardCheck, Send, Database, FileUp } from "lucide-react";
import type { SidebarNavItem } from "../components/Sidebar";

export const healerNavItems: SidebarNavItem[] = [
  { label: "Dashboard", labelKey: "items.dashboard", path: "/",         icon: LayoutDashboard, exact: true },
  { label: "Patients", labelKey: "items.patients",  path: "/patients", icon: Users,    anyOf: ["PATIENT"] },
  { label: "PDFs", labelKey: "items.pdfs",      path: "/pdf-list", icon: FileText, anyOf: ["PDF"] },
  // The colours, chakras and protocols: shared entries plus the healer's own (edits are saved as theirs).
  { label: "Master data", labelKey: "items.master_data", path: "/master-data", icon: Database, anyOf: ["MASTER_DATA_COLORS", "MASTER_DATA_CHAKRAS", "MASTER_DATA_PROTOCOLS"] },
  { label: "Reviews", labelKey: "items.reviews",   path: "/reviews",  icon: ClipboardCheck, requires: { resource: "CASE", operation: "REVIEW" }, requiresFeature: "caseReview", unreadDot: true },
  { label: "Submissions", labelKey: "items.submissions", path: "/submissions", icon: Send, anyOf: ["CASE"], verb: "UPDATE", requiresFeature: "caseReview", unreadDot: true },
  { label: "Old case imports", labelKey: "items.case_imports", path: "/case-imports", icon: FileUp, requires: { resource: "CASE", operation: "IMPORT" } },
  { label: "Profile", labelKey: "items.profile",   path: "/profile",  icon: User },
];
