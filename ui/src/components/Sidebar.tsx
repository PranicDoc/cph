import { Button } from "@/components/ui/button";
import { Link, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { NavUnreadDot } from "./NavUnreadDot";
import { useTranslatedNavItems } from "../i18n/useNavLabels";

export interface SidebarNavItem {
  /** English label; also the fallback when a language has no translation for `labelKey`. */
  label: string;
  /** Key in the "nav" translation file (src/i18n/locales/<language>/nav.json), e.g. "items.dashboard". */
  labelKey?: string;
  path: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Shown only to users who hold `verb` (default READ) on any of these RBAC resources; omit for items everyone sees. */
  anyOf?: string[];
  verb?: string;
  /** Shown only to users who hold exactly this operation on this resource (e.g. CASE:REVIEW). */
  requires?: { resource: string; operation: string };
  /** Hidden while this feature flag is off (the server reports it with the permissions). */
  requiresFeature?: "caseReview" | "razorpayCheckout";
  /** Shown to super admins only, whatever anyone else has been granted. */
  superAdminOnly?: boolean;
  /** Shows a dot while there are unseen review events (the item is one of the review pages that clears it). */
  unreadDot?: boolean;
}

interface SidebarProps {
  items: SidebarNavItem[];
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ items: rawItems, isOpen, onClose }: SidebarProps) {
  const items = useTranslatedNavItems(rawItems);
  const { pathname } = useLocation();

  const navLinks = (
    <nav className="flex flex-col gap-1 py-3 px-2">
      {items.map(({ label, path, icon: Icon, exact, unreadDot }) => {
        const isActive = exact ? pathname === path : pathname.startsWith(path);
        return (
          <Link
            key={path}
            to={path}
            onClick={onClose}
            className={cn(
              "flex items-center gap-3 px-2 py-2 rounded-lg text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-white"
                : "text-text-light hover:bg-muted/50 hover:text-text"
            )}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
            {unreadDot && <NavUnreadDot />}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop — width slides open/closed; border on inner div so it clips cleanly at width 0 */}
      <aside
        style={{ width: isOpen ? "14rem" : "0" }}
        className="hidden md:flex flex-col shrink-0 overflow-hidden transition-all duration-300 ease-in-out"
      >
        <div className="w-56 shrink-0 border-r border-border h-full">
          {navLinks}
        </div>
      </aside>

      {/* Mobile — always in DOM; backdrop fades, drawer slides, pointer-events off when closed */}
      <div
        className={cn(
          "md:hidden fixed inset-0 z-[60] flex",
          isOpen ? "pointer-events-auto" : "pointer-events-none"
        )}
      >
        <div
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity duration-300 ease-in-out",
            isOpen ? "opacity-100" : "opacity-0"
          )}
          onClick={onClose}
          aria-hidden="true"
        />
        <aside
          className={cn(
            "relative w-56 bg-card border-r border-border flex flex-col shadow-xl",
            "transition-transform duration-300 ease-in-out",
            isOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-semibold text-text">Menu</span>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              className="h-auto w-auto p-1 rounded-md text-text-light hover:text-text hover:bg-border"
              aria-label="Close menu"
              >
              <X className="w-4 h-4" />
              </Button>
          </div>
          {navLinks}
        </aside>
      </div>
    </>
  );
}
