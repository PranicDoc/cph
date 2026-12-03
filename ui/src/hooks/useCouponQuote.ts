import { useMutation } from "@tanstack/react-query";
import api from "../lib/axios";
import type { CouponQuote } from "../lib/autoRenew";

export interface CouponQuoteInput {
  code: string;
  packageId: string;
  billingCycle?: "MONTHLY" | "YEARLY";
}

/** A price preview only: nothing is held until the order is created. */
export function useCouponQuote() {
  return useMutation<CouponQuote, Error, CouponQuoteInput>({
    mutationFn: (input) => api.post<CouponQuote>("/api/credits/coupons/quote", input).then((r) => r.data),
  });
}
