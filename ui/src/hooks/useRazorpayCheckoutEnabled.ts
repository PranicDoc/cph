import { useMyPermissions } from "./useMyPermissions";

/**
 * Whether this user may pay online (the server's razorpay_checkout_enabled flag, carried on the
 * permissions payload). False while the permissions load or when they fail. The server refuses paid
 * purchases while it is off.
 */
export function useRazorpayCheckoutEnabled(): boolean {
  const { data } = useMyPermissions();
  return data?.razorpayCheckoutEnabled === true;
}
