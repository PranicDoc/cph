import { useMyPermissions } from "./useMyPermissions";

/**
 * Whether this user may turn on auto-renew (the server's subscription_autorenew_enabled flag). Only
 * opting in depends on it: cancelling is always available.
 */
export function useAutoRenewEnabled(): boolean {
  const { data } = useMyPermissions();
  return data?.autoRenewEnabled === true;
}
