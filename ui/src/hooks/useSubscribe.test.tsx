import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const { post, toast, load, open } = vi.hoisted(() => ({
  post: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  load: vi.fn(),
  open: vi.fn(),
}));

vi.mock("../lib/axios", () => ({ default: { post } }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../lib/razorpay", async () => {
  const actual = await vi.importActual<typeof import("../lib/razorpay")>("../lib/razorpay");
  return { ...actual, loadRazorpayCheckout: load, openRazorpaySubscription: open };
});

import { useSubscribe } from "./useSubscribe";
import { CheckoutCancelled } from "../lib/razorpay";

const created = (gateway: string) => ({
  data: { subscription_id: "s1", provider_subscription_id: "sub_1", gateway, key_id: "rzp_k", package_name: "PRO" },
});
const payload = () => ({
  packageId: "p1", billingCycle: "MONTHLY" as const, couponCode: "SAVE", termsVersion: 3,
  attempt: { key: "k1", consented: false },
});

function setup() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return renderHook(() => useSubscribe(), { wrapper });
}

describe("useSubscribe", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records consent, subscribes with the key, takes payment and confirms", async () => {
    post.mockResolvedValueOnce({}).mockResolvedValueOnce(created("razorpay")).mockResolvedValueOnce({});
    open.mockResolvedValue({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_1", razorpay_signature: "sig" });
    const { result } = setup();
    result.current.mutate(payload());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(post.mock.calls[0]).toEqual(["/api/v1/consents", { consentType: "AUTO_RENEWAL_TERMS", policyVersion: 3 }]);
    expect(post.mock.calls[1]).toEqual([
      "/api/credits/subscriptions",
      { packageId: "p1", billingCycle: "MONTHLY", couponCode: "SAVE" },
      { headers: { "X-Idempotency-Key": "k1" } },
    ]);
    expect(open.mock.calls[0][0]).toMatchObject({ keyId: "rzp_k", subscriptionId: "sub_1" });
    expect(post.mock.calls[2]).toEqual([
      "/api/credits/subscriptions/s1/confirm", { payment_id: "pay_1", signature: "sig" },
    ]);
  });

  it("a retry after closing checkout doesn't record consent again", async () => {
    post.mockResolvedValueOnce({}).mockResolvedValueOnce(created("razorpay")).mockResolvedValueOnce(created("razorpay"));
    open.mockRejectedValue(new CheckoutCancelled());
    const { result } = setup();
    const attempt = payload();
    result.current.mutate(attempt);
    await waitFor(() => expect(result.current.isError).toBe(true));
    result.current.mutate(attempt);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3));

    expect(post.mock.calls.filter((c) => c[0] === "/api/v1/consents")).toHaveLength(1);
  });

  it("without a real gateway uses a payment ID of its own per subscription", async () => {
    post.mockResolvedValueOnce({}).mockResolvedValueOnce(created("noop")).mockResolvedValueOnce({});
    const { result } = setup();
    result.current.mutate(payload());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(open).not.toHaveBeenCalled();
    expect(post.mock.calls[2][1]).toEqual({ payment_id: "noop_s1", signature: "noop" });
  });

  it("a refused charge says the payment is being refunded", async () => {
    post.mockResolvedValueOnce({}).mockResolvedValueOnce(created("razorpay"))
      .mockRejectedValueOnce({ response: { status: 409 } });
    open.mockResolvedValue({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_1", razorpay_signature: "sig" });
    const { result } = setup();
    result.current.mutate(payload());
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(toast.error.mock.calls[0][0]).toMatch(/refunded in full/);
  });
});
