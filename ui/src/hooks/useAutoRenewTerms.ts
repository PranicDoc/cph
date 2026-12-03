import { useQuery } from "@tanstack/react-query";
import api from "../lib/axios";

export const AUTO_RENEW_CONSENT = "AUTO_RENEWAL_TERMS";

export interface AutoRenewTerms {
  consentType: string;
  policyVersion: number;
  content: string | null;
}

/** The auto-renewal terms as currently published; null until an admin publishes them. */
export function useAutoRenewTerms(enabled: boolean) {
  return useQuery<AutoRenewTerms | null>({
    queryKey: ["auto-renew-terms"],
    queryFn: () =>
      api.get<AutoRenewTerms[]>("/api/v1/consents/policy-versions/active").then((r) =>
        r.data
          .filter((p) => p.consentType === AUTO_RENEW_CONSENT)
          .sort((a, b) => b.policyVersion - a.policyVersion)[0] ?? null
      ),
    enabled,
    staleTime: 60 * 1000,
  });
}
