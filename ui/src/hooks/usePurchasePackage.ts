import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../lib/axios";
import { extractDetail } from "../lib/utils";
import { CheckoutCancelled, loadRazorpayCheckout, openRazorpayCheckout } from "../lib/razorpay";

export interface PurchasePayload {
  /** A plan (with its billing period) or a top-up pack. */
  packageId?: string;
  billingCycle?: "MONTHLY" | "YEARLY";
  topupPackId?: string;
  /** Plans only. */
  couponCode?: string;
  ownerType: string;
  ownerId: string;
  idempotencyKey: string;
}

export interface PurchaseResponse {
  purchase_reference: string;
  credits_added: number;
  new_balance: number;
}

interface OrderResponse {
  status: "CREATED" | "PAID";
  gateway: "noop" | "razorpay";
  order_id: string;
  amount_paise: number;
  currency: string;
  key_id: string;
  package_name: string;
  purchase: PurchaseResponse | null;
}

/** Paid, but the credits could not be added: the server refunds the payment. */
export class PaymentRefunding extends Error {
  constructor() {
    super("We couldn't add your credits, so your payment is being refunded in full.");
  }
}

/** Paid, but the confirmation did not get through: the webhook or the recheck settles it. */
export class PaymentUnconfirmed extends Error {
  constructor() {
    super("We could not confirm your payment yet. Please don't pay again: your credits will be added, or the payment refunded.");
  }
}

/** What changes after any payment: the balance, the plans still on offer, top-ups and auto-renew. */
export function refreshAfterPurchase(qc: QueryClient) {
  // Without this, PlanPicker keeps showing the pre-purchase plan_tier/balance
  // until something else happens to trigger a refetch (e.g. a remount).
  qc.invalidateQueries({ queryKey: ["credit-account"] });
  qc.invalidateQueries({ queryKey: ["my-credit-transactions"] });
  // An upgrade changes which plans may still be offered (only higher ones).
  qc.invalidateQueries({ queryKey: ["credit-packages"] });
  qc.invalidateQueries({ queryKey: ["topup-packs"] });
  qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
  // A new plan stops the auto-renewal of the one it replaces.
  qc.invalidateQueries({ queryKey: ["subscription"] });
}

/** Toasts a failed or abandoned payment. */
export function reportPaymentError(qc: QueryClient, e: Error) {
  if (e instanceof CheckoutCancelled) {
    toast.info("Payment cancelled");
    return;
  }
  if (e instanceof PaymentRefunding || e instanceof PaymentUnconfirmed) {
    // The balance may already have moved (the webhook can win the race).
    qc.invalidateQueries({ queryKey: ["credit-account"] });
    toast.error(e.message, { duration: 15000 });
    return;
  }
  toast.error(extractDetail(e) || "Purchase failed — please try again", {
    duration: 5000,
  });
}

export function usePurchasePackage() {
  const qc = useQueryClient();
  return useMutation<PurchaseResponse, Error, PurchasePayload>({
    mutationFn: async (payload: PurchasePayload) => {
      const owner = { ownerType: payload.ownerType, ownerId: payload.ownerId };
      const { data: order } = await api.post<OrderResponse>(
        "/api/credits/purchase/orders",
        {
          packageId: payload.packageId,
          billingCycle: payload.billingCycle,
          topupPackId: payload.topupPackId,
          couponCode: payload.couponCode,
          ...owner,
        },
        { headers: { "X-Idempotency-Key": payload.idempotencyKey } }
      );
      if (order.status === "PAID") {
        if (!order.purchase) throw new Error("Order already paid — please refresh");
        return order.purchase;
      }

      let paymentId = "noop";
      let signature = "noop";
      if (order.gateway !== "noop") {
        await loadRazorpayCheckout();
        const paid = await openRazorpayCheckout({
          keyId: order.key_id,
          orderId: order.order_id,
          amountPaise: order.amount_paise,
          currency: order.currency,
          description: order.package_name,
          onPaymentFailed: (description) =>
            toast.error(description || "Payment failed — you can try again"),
        });
        if (paid.razorpay_order_id !== order.order_id) throw new Error("Payment order mismatch");
        paymentId = paid.razorpay_payment_id;
        signature = paid.razorpay_signature;
      }
      try {
        const { data } = await api.post<PurchaseResponse>(
          `/api/credits/purchase/orders/${order.order_id}/confirm`,
          { ...owner, payment_id: paymentId, signature }
        );
        return data;
      } catch (e) {
        if (order.gateway === "noop") throw e;
        const status = (e as { response?: { status?: number } }).response?.status;
        throw status === 409 ? new PaymentRefunding() : new PaymentUnconfirmed();
      }
    },
    onSuccess: () => {
      refreshAfterPurchase(qc);
      toast.success("Purchase successful");
    },
    onError: (e) => reportPaymentError(qc, e),
  });
}
