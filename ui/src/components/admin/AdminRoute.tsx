import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { Activity } from "lucide-react";
import { useMyPermissions } from "../../hooks/useMyPermissions";
import { useAdminAccess } from "../../hooks/useAdminAccess";
import { adminNavItems } from "../../config/adminNavItems";
import { adminItemForPath, canSeeNavItem, firstAdminPath } from "../../lib/adminAccess";

function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <Activity className="w-10 h-10 text-primary animate-pulse" />
        <p className="text-text-light font-medium">Loading...</p>
      </div>
    </div>
  );
}

/**
 * Gate for "/admin": only for the super admin, by /auth/me's `adminAccess`. Anyone else is sent
 * home, as if there were no admin app. Inside it each screen still needs its permission (see
 * adminNavItems); "/admin" itself opens the first screen. The server checks every request on its own.
 */
export default function AdminRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const { data: permissions, isLoading: permissionsLoading, isError } = useMyPermissions();
  const { adminAccess, isLoading: accessLoading } = useAdminAccess();
  const { pathname } = useLocation();

  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (accessLoading) return <Loading />;
  if (!adminAccess) return <Navigate to="/" replace />;
  if (permissionsLoading) return <Loading />;
  if (isError) return <Navigate to="/forbidden" replace />;

  const first = firstAdminPath(permissions, adminNavItems);
  if (!first) return <Navigate to="/forbidden" replace />;

  const item = adminItemForPath(pathname, adminNavItems);
  if (!item) return pathname === "/admin" || pathname === "/admin/" ? <Navigate to={first} replace /> : <Outlet />;
  if (!canSeeNavItem(permissions, item)) return <Navigate to="/forbidden" replace />;

  return <Outlet />;
}
