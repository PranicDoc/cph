import { LayoutDashboard, Users, FileText, User, ClipboardCheck, Send } from "lucide-react";
import type { SidebarNavItem } from "../components/Sidebar";

export const healerNavItems: SidebarNavItem[] = [
  { label: "Dashboard", labelKey: "items.dashboard", path: "/",         icon: LayoutDashboard, exact: true },
  { label: "Patients", labelKey: "items.patients",  path: "/patients", icon: Users,    anyOf: ["PATIENT"] },
  { label: "PDFs", labelKey: "items.pdfs",      path: "/pdf-list", icon: FileText, anyOf: ["PDF"] },
  { label: "Reviews", labelKey: "items.reviews",   path: "/reviews",  icon: ClipboardCheck, requires: { resource: "CASE", operation: "REVIEW" }, requiresFeature: "caseReview", unreadDot: true },
  { label: "Submissions", labelKey: "items.submissions", path: "/submissions", icon: Send, anyOf: ["CASE"], verb: "UPDATE", requiresFeature: "caseReview", unreadDot: true },
  { label: "Profile", labelKey: "items.profile",   path: "/profile",  icon: User },
];
