import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../lib/axios";
import { extractDetail } from "../lib/utils";

export interface LegacyPurchasePayload {
  packageId: string;
  ownerType: string;
  ownerId: string;
  idempotencyKey: string;
}

export interface LegacyPurchaseResponse {
  purchase_reference: string;
  credits_added: number;
  new_balance: number;
}

export function useLegacyPurchasePackage() {
  const qc = useQueryClient();
  return useMutation<LegacyPurchaseResponse, Error, LegacyPurchasePayload>({
    mutationFn: (payload: LegacyPurchasePayload) =>
      api
        .post(
          "/api/credits/purchase",
          {
            packageId: payload.packageId,
            ownerType: payload.ownerType,
            ownerId: payload.ownerId,
          },
          {
            headers: {
              "X-Idempotency-Key": payload.idempotencyKey,
            },
          }
        )
        .then((r) => r.data),
    onSuccess: () => {
      // Without this, PlanPicker keeps showing the pre-purchase plan_tier/balance
      // until something else happens to trigger a refetch (e.g. a remount).
      qc.invalidateQueries({ queryKey: ["credit-account"] });
      qc.invalidateQueries({ queryKey: ["my-credit-transactions"] });
      // An upgrade changes which plans may still be offered (only higher ones).
      qc.invalidateQueries({ queryKey: ["credit-packages"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success("Purchase successful");
    },
    onError: (e) =>
      toast.error(extractDetail(e) || "Purchase failed — please try again", {
        duration: 5000,
      }),
  });
}
