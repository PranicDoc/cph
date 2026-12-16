import { useQuery } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { CaseSummaryData } from "@/pages/CaseSummary";

/** A case's full summary (patient, details, history, sessions, closure), as the summary screens show it. */
export function useCaseSummary(healingCaseId: string | undefined) {
  return useQuery<CaseSummaryData>({
    queryKey: ["case-summary", healingCaseId],
    queryFn: async () => {
      const res = await api.get(`/api/v1/cases/${healingCaseId}/summary`);
      return res.data.data;
    },
    enabled: !!healingCaseId,
  });
}
