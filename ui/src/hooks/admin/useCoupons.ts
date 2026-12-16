import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/lib/axios";
import { toInput, type Coupon, type CouponDraft } from "@/lib/coupons";
import { extractDetail } from "@/lib/utils";

const QK = ["admin-coupons"] as const;
const BASE = "/api/admin/credit/coupons";

/** Every coupon, for the super admin. */
export function useCoupons() {
  return useQuery<Coupon[]>({ queryKey: QK, queryFn: () => api.get(BASE).then((r) => r.data) });
}

/** Creates or updates one coupon; one idempotency key per form, so retrying a lost create can't make a second coupon. */
export function useSaveCoupon(initial: Coupon | undefined, onDone: () => void) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (d: CouponDraft) =>
      initial
        ? api.put(`${BASE}/${initial.id}`, toInput(d))
        : api.post(BASE, toInput(d), { headers: { "X-Idempotency-Key": key.current } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Saved");
      onDone();
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to save", { duration: 5000 }),
  });
}

/** Deletes a coupon that has never been used. */
export function useDeleteCoupon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to delete", { duration: 8000 }),
  });
}
