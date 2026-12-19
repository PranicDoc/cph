import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import type { UserProfileIconProps } from "./types/user-profile";
import { CreditCard, LogOut, MessageSquare, Settings, ShieldCheck } from "lucide-react";
import { useUiVersion, type ThemeChoice } from "../../ui-version";
import { UpgradePlanDialog } from "../UpgradePlanDialog";
import { useMyPermissions } from "../../hooks/useMyPermissions";
import { useAdminAccess } from "../../hooks/useAdminAccess";
import { adminNavItems } from "../../config/adminNavItems";
import { firstAdminPath } from "../../lib/adminAccess";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// ── Helpers ──
function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

const FEEDBACK_HREF = "mailto:hello@healingark.in?subject=New%20view%20feedback";

// ── Component ──
export function UserProfileIcon({
  onSettings,
  className = "",
}: UserProfileIconProps) {
  const { user, logout } = useAuth();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const { isNewView, theme, setTheme } = useUiVersion();
  const { data: permissions } = useMyPermissions();
  const { adminAccess } = useAdminAccess();
  const { pathname } = useLocation();
  // Only the super admin gets a way in (/auth/me's adminAccess); healers never see that admin exists.
  const adminPath = !adminAccess || pathname.startsWith("/admin") ? null : firstAdminPath(permissions, adminNavItems);

  if (!user) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={`w-9 h-9 rounded-full overflow-hidden border-2 border-gray-200 hover:border-indigo-400 p-0 hover:bg-transparent ${className}`}
          >
            <Avatar className="w-full h-full rounded-full">
              {user.avatarUrl && (
                <AvatarImage src={user.avatarUrl} alt={user.fullName} />
              )}
              <AvatarFallback className="bg-indigo-600 text-white text-sm font-semibold rounded-none">
                {getInitials(user.fullName)}
              </AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="p-0">
            <div className="flex items-center gap-3 px-4 py-3">
              <Avatar className="w-10 h-10">
                {user.avatarUrl && (
                  <AvatarImage src={user.avatarUrl} alt={user.fullName} />
                )}
                <AvatarFallback className="bg-indigo-600 text-white text-sm font-semibold">
                  {getInitials(user.fullName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {user.fullName}
                </p>
                <p className="text-xs text-gray-500 truncate font-normal">
                  {user.email}
                </p>
              </div>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => setShowUpgradeModal(true)}>
              <CreditCard className="w-4 h-4 text-gray-400" />
              Upgrade Plan
            </DropdownMenuItem>
            {adminPath && (
              <DropdownMenuItem asChild>
                <Link to={adminPath}>
                  <ShieldCheck className="w-4 h-4 text-gray-400" />
                  Admin
                </Link>
              </DropdownMenuItem>
            )}
            {onSettings && (
              <DropdownMenuItem onSelect={() => onSettings()}>
                <Settings className="w-4 h-4 text-gray-400" />
                Settings
              </DropdownMenuItem>
            )}
            {isNewView && (
              <DropdownMenuItem asChild>
                <a href={FEEDBACK_HREF}>
                  <MessageSquare className="w-4 h-4 text-gray-400" />
                  Share feedback
                </a>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => logout()}
            >
              <LogOut className="w-4 h-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuGroup>
          {isNewView && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">
                Theme
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(v) => setTheme(v as ThemeChoice)}
              >
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <UpgradePlanDialog open={showUpgradeModal} onOpenChange={setShowUpgradeModal} ownerId={user?.id ?? ""} />
    </>
  );
}

export default UserProfileIcon;
