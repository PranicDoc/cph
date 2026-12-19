import { useQuery } from "@tanstack/react-query";
import api from "../lib/axios";
import { useAuth } from "../context/AuthContext";

/** GET /api/v1/auth/me: who is signed in, and whether they may open the admin app. */
export interface Me {
  id: string;
  role: string | null;
  /** True only for the super admin (SUPADM). The server checks every admin request again. */
  adminAccess: boolean;
}

/**
 * Whether the signed-in user may open the admin app, from /auth/me's `adminAccess`. Only the
 * super admin gets it; everyone else never sees the Admin entry or the /admin routes.
 * False while loading, so the Admin entry never flashes up for a healer.
 */
export function useAdminAccess() {
  const { user, isAuthenticated } = useAuth();
  const query = useQuery<Me>({
    queryKey: ["auth-me", user?.id],
    queryFn: () => api.get("/api/v1/auth/me").then((r) => r.data),
    enabled: isAuthenticated && !!user?.id,
    staleTime: 60_000,
  });
  return {
    adminAccess: query.data?.adminAccess === true,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
