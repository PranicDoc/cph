import { LayoutDashboard, Users, FileText, User, ClipboardCheck, Send, Database } from "lucide-react";
import type { SidebarNavItem } from "../components/Sidebar";

export const healerNavItems: SidebarNavItem[] = [
  { label: "Dashboard", path: "/",         icon: LayoutDashboard, exact: true },
  { label: "Patients",  path: "/patients", icon: Users,    anyOf: ["PATIENT"] },
  { label: "PDFs",      path: "/pdf-list", icon: FileText, anyOf: ["PDF"] },
  // The colours, chakras and protocols: shared entries plus the healer's own (edits are saved as theirs).
  { label: "Master data", path: "/master-data", icon: Database, anyOf: ["MASTER_DATA_COLORS", "MASTER_DATA_CHAKRAS", "MASTER_DATA_PROTOCOLS"] },
  { label: "Reviews",   path: "/reviews",  icon: ClipboardCheck, requires: { resource: "CASE", operation: "REVIEW" }, requiresFeature: "caseReview", unreadDot: true },
  { label: "Submissions", path: "/submissions", icon: Send, anyOf: ["CASE"], verb: "UPDATE", requiresFeature: "caseReview", unreadDot: true },
  { label: "Profile",   path: "/profile",  icon: User },
];
