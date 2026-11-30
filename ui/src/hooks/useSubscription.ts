import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../lib/axios";
import { extractDetail } from "../lib/utils";

export interface Subscription {
  id: string;
  package_name: string;
  billing_cycle: "MONTHLY" | "YEARLY";
  status: "PENDING" | "ACTIVE" | "HALTED" | "CANCELLED" | "COMPLETED";
  cancel_reason: string | null;
  recurring_amount_paise: number;
  ends_with_discount: boolean;
  period_ends_at: string | null;
}

/** The healer's auto-renewal, or null when they have never had one. */
export function useSubscription() {
  return useQuery<Subscription | null>({
    queryKey: ["subscription"],
    queryFn: () =>
      api.get("/api/credits/subscriptions/current").then((r) => (r.data?.data ? JSON.parse(r.data.data) : null)),
    staleTime: 60 * 1000,
  });
}

export function useCancelAutoRenew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post("/api/credits/subscriptions/cancel"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["subscription"] });
      toast.success("Auto-renew cancelled. You won't be charged again.");
    },
    onError: (e) =>
      toast.error(extractDetail(e) || "Couldn't cancel auto-renew. Please try again.", { duration: 8000 }),
  });
}
