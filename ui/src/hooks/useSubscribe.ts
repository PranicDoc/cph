import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../lib/axios";
import { loadRazorpayCheckout, openRazorpaySubscription } from "../lib/razorpay";
import { AUTO_RENEW_CONSENT } from "./useAutoRenewTerms";
import { PaymentRefunding, PaymentUnconfirmed, refreshAfterPurchase, reportPaymentError } from "./usePurchasePackage";

/** One try at subscribing to one thing; kept across retries so they repeat the same request. */
export interface SubscribeAttempt {
  key: string;
  /** The acceptance is recorded once: a new record would make the retry a different request. */
  consented: boolean;
}

export interface SubscribePayload {
  packageId: string;
  billingCycle: "MONTHLY" | "YEARLY";
  couponCode?: string;
  termsVersion: number;
  attempt: SubscribeAttempt;
}

interface SubscribeResponse {
  subscription_id: string;
  provider_subscription_id: string;
  gateway: "noop" | "razorpay";
  key_id: string;
  package_name: string;
}

/** Records the buyer's consent, creates the subscription, takes the first payment and confirms it. */
export function useSubscribe() {
  const qc = useQueryClient();
  return useMutation<void, Error, SubscribePayload>({
    mutationFn: async ({ packageId, billingCycle, couponCode, termsVersion, attempt }) => {
      if (!attempt.consented) {
        await api.post("/api/v1/consents", { consentType: AUTO_RENEW_CONSENT, policyVersion: termsVersion });
        attempt.consented = true;
      }
      const { data: sub } = await api.post<SubscribeResponse>(
        "/api/credits/subscriptions",
        { packageId, billingCycle, couponCode },
        { headers: { "X-Idempotency-Key": attempt.key } }
      );
      // Without a real gateway the payment ID still has to differ per subscription.
      let paymentId = `noop_${sub.subscription_id}`;
      let signature = "noop";
      if (sub.gateway !== "noop") {
        await loadRazorpayCheckout();
        const paid = await openRazorpaySubscription({
          keyId: sub.key_id,
          subscriptionId: sub.provider_subscription_id,
          description: sub.package_name,
          onPaymentFailed: (description) => toast.error(description || "Payment failed — you can try again"),
        });
        if (paid.razorpay_subscription_id !== sub.provider_subscription_id) {
          throw new Error("Payment subscription mismatch");
        }
        paymentId = paid.razorpay_payment_id;
        signature = paid.razorpay_signature;
      }
      try {
        await api.post(`/api/credits/subscriptions/${sub.subscription_id}/confirm`, {
          payment_id: paymentId,
          signature,
        });
      } catch (e) {
        if (sub.gateway === "noop") throw e;
        const status = (e as { response?: { status?: number } }).response?.status;
        throw status === 409 ? new PaymentRefunding() : new PaymentUnconfirmed();
      }
    },
    onSuccess: () => {
      refreshAfterPurchase(qc);
      toast.success("Auto-renew is on. You can cancel it from your profile.");
    },
    onError: (e) => reportPaymentError(qc, e),
  });
}
