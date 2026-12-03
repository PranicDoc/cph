const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpaySubscriptionSuccess {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export class CheckoutCancelled extends Error {
  constructor(message = "Payment cancelled") {
    super(message);
    this.name = "CheckoutCancelled";
  }
}

interface RazorpayOptions {
  key: string;
  /** A one-time payment names an order and its amount; auto-renew names a subscription. */
  order_id?: string;
  amount?: number;
  currency?: string;
  subscription_id?: string;
  name: string;
  description: string;
  handler: (response: RazorpaySuccess) => void;
  modal: { ondismiss: () => void };
  /** Lists the payment methods up front so none is hidden behind "More payment options". */
  config?: {
    display: {
      blocks: Record<string, { name: string; instruments: { method: string }[] }>;
      sequence: string[];
      preferences: { show_default_blocks: boolean };
    };
  };
}

interface RazorpayFailure {
  error?: { description?: string };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: "payment.failed", cb: (response: RazorpayFailure) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let loading: Promise<void> | null = null;

/** Injects Razorpay's checkout.js exactly once; a failed load can be retried. */
export function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("Could not load the payment gateway. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function openRazorpayCheckout(o: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  description: string;
  /** Called on each failed attempt; the modal stays open so the user can retry. */
  onPaymentFailed?: (description: string) => void;
}): Promise<RazorpaySuccess> {
  return new Promise<RazorpaySuccess>((resolve, reject) => {
    const Ctor = window.Razorpay;
    if (!Ctor) {
      reject(new Error("Payment gateway is not loaded"));
      return;
    }
    const rzp = new Ctor({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amountPaise,
      currency: o.currency,
      name: "HealingARK",
      description: o.description,
      handler: (response) => resolve(response),
      modal: { ondismiss: () => reject(new CheckoutCancelled()) },
      // A method the Razorpay account has not enabled (check Dashboard > Payment Methods) is simply
      // not shown; the rest stay visible at the top level instead of under "More payment options".
      config: {
        display: {
          blocks: {
            upi: { name: "Pay via UPI", instruments: [{ method: "upi" }] },
            netbanking: { name: "Netbanking", instruments: [{ method: "netbanking" }] },
            card: { name: "Cards", instruments: [{ method: "card" }] },
            wallet: { name: "Wallets", instruments: [{ method: "wallet" }] },
          },
          sequence: ["block.upi", "block.netbanking", "block.card", "block.wallet"],
          preferences: { show_default_blocks: false },
        },
      },
    });
    // Do not settle here: Razorpay keeps the modal open for a retry. Only a success or dismiss settles.
    rzp.on("payment.failed", (r) => o.onPaymentFailed?.(r.error?.description ?? ""));
    rzp.open();
  });
}

/**
 * Authorises auto-renew. Razorpay itself offers only the methods that can be charged again, so no
 * list of methods is forced here.
 */
export function openRazorpaySubscription(o: {
  keyId: string;
  subscriptionId: string;
  description: string;
  onPaymentFailed?: (description: string) => void;
}): Promise<RazorpaySubscriptionSuccess> {
  return new Promise<RazorpaySubscriptionSuccess>((resolve, reject) => {
    const Ctor = window.Razorpay;
    if (!Ctor) {
      reject(new Error("Payment gateway is not loaded"));
      return;
    }
    const rzp = new Ctor({
      key: o.keyId,
      subscription_id: o.subscriptionId,
      name: "HealingARK",
      description: o.description,
      // For a subscription, checkout answers with the subscription ID instead of an order ID.
      handler: (response) => resolve(response as unknown as RazorpaySubscriptionSuccess),
      modal: { ondismiss: () => reject(new CheckoutCancelled()) },
    });
    rzp.on("payment.failed", (r) => o.onPaymentFailed?.(r.error?.description ?? ""));
    rzp.open();
  });
}
