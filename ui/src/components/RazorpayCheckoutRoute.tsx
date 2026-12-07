import { Navigate, Outlet } from "react-router-dom";
import { useMyPermissions } from "../hooks/useMyPermissions";

/**
 * Layout route for screens that exist only with online payment (razorpay_checkout_enabled). Renders
 * nothing while the permissions load, the screen when the flag is on, and sends everyone to the admin
 * home when it is off.
 */
export function RazorpayCheckoutRoute() {
  const { data, isPending } = useMyPermissions();
  if (isPending) return null;
  if (data?.razorpayCheckoutEnabled !== true) return <Navigate to="/admin" replace />;
  return <Outlet />;
}
