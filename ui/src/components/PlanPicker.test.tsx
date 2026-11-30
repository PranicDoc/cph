import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockPurchase, mockPackages, mockOnline, mockTopups, mockAutoRenew, mockQuote, mockSubscribe } = vi.hoisted(() => ({
  mockAutoRenew: vi.fn(() => false),
  mockQuote: vi.fn(),
  mockSubscribe: vi.fn(),
  mockTopups: vi.fn(),
  mockOnline: vi.fn(() => true),
  mockPurchase: vi.fn(),
  mockPackages: vi.fn(),
}));

vi.mock("../hooks/useRazorpayCheckoutEnabled", () => ({ useRazorpayCheckoutEnabled: () => mockOnline() }));
vi.mock("../hooks/useTopupPacks", () => ({ useTopupPacks: () => ({ data: mockTopups() }) }));
vi.mock("../ui-version", () => ({ useUiVersion: () => ({ isNewView: false }) }));
vi.mock("../hooks/useAutoRenewEnabled", () => ({ useAutoRenewEnabled: () => mockAutoRenew() }));
vi.mock("../hooks/useAutoRenewTerms", () => ({
  useAutoRenewTerms: () => ({ data: { policyVersion: 3, content: "The terms." } }),
}));
vi.mock("../hooks/useCouponQuote", () => ({
  useCouponQuote: () => ({ mutate: mockQuote, isPending: false }),
}));
vi.mock("../hooks/useSubscribe", () => ({
  useSubscribe: () => ({ mutate: mockSubscribe, isPending: false }),
}));
vi.mock("../hooks/usePurchasePackage", () => ({
  usePurchasePackage: () => ({ mutate: mockPurchase, isPending: false }),
}));
vi.mock("../hooks/useCreditAccount", () => ({
  useCreditAccount: () => ({ data: { plan_tier: "FREE", plan_expires_at: null } }),
}));
vi.mock("../hooks/useCreditPackages", async () => {
  const actual = await vi.importActual<typeof import("../hooks/useCreditPackages")>("../hooks/useCreditPackages");
  return { ...actual, useCreditPackages: () => mockPackages() };
});

import { PlanPicker } from "./PlanPicker";

const pkg = (over: Record<string, unknown>) => ({
  id: "id",
  name: "X",
  credits: 5,
  price_paise: 0,
  currency: "INR",
  active: true,
  display_order: 1,
  validity_value: 14,
  validity_unit: "DAYS",
  ...over,
});

describe("PlanPicker, free-priced packages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [
        pkg({ id: "free", name: "FREE", display_order: 0 }),
        pkg({ id: "trial", name: "BETA TRIAL", display_order: 1 }),
      ],
    });
  });

  it("purchases a free trial package instead of just closing", async () => {
    const onComplete = vi.fn();
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={onComplete} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Start Free Trial" }));

    expect(mockPurchase).toHaveBeenCalledTimes(1);
    expect(mockPurchase.mock.calls[0][0]).toMatchObject({ packageId: "trial", ownerId: "u1" });
  });

  it("does not purchase the built-in FREE plan", async () => {
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [pkg({ id: "free", name: "FREE", display_order: 0 })],
    });
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    // The account is on FREE, so its card is the current plan and has nothing to buy.
    expect(screen.getByRole("button", { name: "Current Plan" })).toBeDisabled();
    expect(mockPurchase).not.toHaveBeenCalled();
  });
});

describe("PlanPicker, idempotency keys", () => {
  it("reuses the key for the same package and rotates it for a different one", async () => {
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [
        pkg({ id: "free", name: "FREE", display_order: 0 }),
        pkg({ id: "a", name: "ALPHA", price_paise: 100, display_order: 1 }),
        pkg({ id: "b", name: "BETA", price_paise: 200, display_order: 2 }),
      ],
    });
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);
    const user = userEvent.setup();
    mockPurchase.mockClear();
    // A paid plan is confirmed before it is bought; cards are listed in display order.
    await user.click(screen.getAllByRole("button", { name: "Select Plan" })[0]);
    await user.click(screen.getByRole("button", { name: /^Pay / }));
    await user.click(screen.getByRole("button", { name: /^Pay / }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getAllByRole("button", { name: "Select Plan" })[1]);
    await user.click(screen.getByRole("button", { name: /^Pay / }));
    const keys = mockPurchase.mock.calls.map((c) => [c[0].packageId, c[0].idempotencyKey]);
    expect(keys[0][0]).toBe(keys[1][0]);
    expect(keys[0][1]).toBe(keys[1][1]);
    expect(keys[2][0]).not.toBe(keys[0][0]);
    expect(keys[2][1]).not.toBe(keys[0][1]);
  });
});

describe("PlanPicker, online payment switched off", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOnline.mockReturnValue(false);
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [
        pkg({ id: "trial", name: "BETA TRIAL", display_order: 1 }),
        pkg({ id: "gold", name: "GOLD", price_paise: 49900, display_order: 2 }),
      ],
    });
  });

  it("disables paid plans, says why, and keeps the free trial", async () => {
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Not available yet" })).toBeDisabled();
    expect(screen.getByText(/Online payment isn.t available yet/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Start Free Trial" }));
    expect(mockPurchase).toHaveBeenCalledTimes(1);
  });
});

const cycle = (billing_cycle: string, over: Record<string, unknown> = {}) => ({
  billing_cycle, list_price_paise: 600000, price_paise: 500000, renewal_price_paise: 600000,
  offer_tag: "Opening offer", credits: 25, purchasable: true, ...over,
});

describe("PlanPicker, monthly and yearly", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOnline.mockReturnValue(true);
    mockTopups.mockReturnValue({
      eligible: true,
      packs: [{ id: "t1", credits: 5, list_price_paise: 125000, price_paise: 110000, offer_tag: "Great deal" }],
    });
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [pkg({
        id: "pro", name: "PRO", price_paise: 600000, display_order: 3,
        prices: [
          cycle("MONTHLY", { list_price_paise: 50000, price_paise: 50000, renewal_price_paise: 50000, offer_tag: null, credits: 2 }),
          cycle("YEARLY"),
        ],
      })],
    });
  });

  it("opens on yearly with the offer, its tag and how long it lasts", () => {
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Yearly" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Opening offer")).toBeInTheDocument();
    expect(screen.getByText("₹5,000 for the first year, then ₹6,000 per year")).toBeInTheDocument();
    expect(screen.getByText("25 credits")).toBeInTheDocument();
  });

  it("switching to monthly, then confirming, buys the monthly price", async () => {
    const user = userEvent.setup();
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Monthly" }));
    await user.click(screen.getByRole("button", { name: "Select Plan" }));
    expect(mockPurchase).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Pay ₹500" }));

    expect(mockPurchase.mock.calls[0][0]).toMatchObject({ packageId: "pro", billingCycle: "MONTHLY", ownerId: "u1" });
  });

  it("buys a top-up pack from the bottom button", async () => {
    const user = userEvent.setup();
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Top up credits" }));
    await user.click(screen.getByRole("button", { name: "Pay ₹1,100" }));

    expect(mockPurchase.mock.calls[0][0]).toMatchObject({ topupPackId: "t1" });
    expect(mockPurchase.mock.calls[0][0].packageId).toBeUndefined();
  });

  it("without a paid plan the top-up button is disabled", () => {
    mockTopups.mockReturnValue({ eligible: false, packs: [] });
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Top up credits" })).toBeDisabled();
  });
});

describe("PlanPicker, coupons and auto-renew", () => {
  const monthly = cycle("MONTHLY", {
    list_price_paise: 50000, price_paise: 50000, renewal_price_paise: 50000, offer_tag: null, credits: 2,
  });
  const quoteResult = (over: Record<string, unknown>) => (_: unknown, opts: { onSuccess: (r: unknown) => void }) =>
    opts.onSuccess({
      valid: true, reason: null, message: null, price_paise: 50000, discount_paise: 10000,
      final_price_paise: 40000, renewal_price_paise: 50000, duration_months: 0, ...over,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnline.mockReturnValue(true);
    mockAutoRenew.mockReturnValue(false);
    mockTopups.mockReturnValue({ eligible: false, packs: [] });
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [pkg({ id: "pro", name: "PRO", price_paise: 50000, prices: [monthly] })],
    });
  });

  const openConfirm = async () => {
    const user = userEvent.setup();
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Monthly" }));
    await user.click(screen.getByRole("button", { name: "Select Plan" }));
    return user;
  };

  it("applies a coupon to the amount and sends the code with the order", async () => {
    mockQuote.mockImplementation(quoteResult({}));
    const user = await openConfirm();

    await user.type(screen.getByLabelText("Coupon code"), "save100");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(mockQuote.mock.calls[0][0]).toEqual({ code: "SAVE100", packageId: "pro", billingCycle: "MONTHLY" });
    await user.click(screen.getByRole("button", { name: "Pay ₹400" }));

    expect(mockPurchase.mock.calls[0][0]).toMatchObject({ packageId: "pro", couponCode: "SAVE100" });
  });

  it("says why a coupon can't be used and charges the normal price", async () => {
    mockQuote.mockImplementation(quoteResult({ valid: false, message: "This coupon has expired" }));
    const user = await openConfirm();

    await user.type(screen.getByLabelText("Coupon code"), "old");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(screen.getByRole("alert")).toHaveTextContent("This coupon has expired");
    await user.click(screen.getByRole("button", { name: "Pay ₹500" }));
    expect(mockPurchase.mock.calls[0][0].couponCode).toBeUndefined();
  });

  it("has no auto-renew choice while the flag is off", async () => {
    await openConfirm();

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("is off until chosen, needs the terms accepted, then subscribes", async () => {
    mockAutoRenew.mockReturnValue(true);
    const user = await openConfirm();

    const renew = screen.getByRole("checkbox", { name: /Renew automatically/ });
    expect(renew).not.toBeChecked();
    await user.click(renew);
    const submit = screen.getByRole("button", { name: "Subscribe · ₹500" });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /I agree/ }));
    await user.click(submit);
    await user.click(submit);

    expect(mockPurchase).not.toHaveBeenCalled();
    const [first, retry] = mockSubscribe.mock.calls.map((c) => c[0]);
    expect(first).toMatchObject({ packageId: "pro", billingCycle: "MONTHLY", termsVersion: 3 });
    // The retry is the same attempt, so the server sees the same request.
    expect(retry.attempt).toBe(first.attempt);
  });

  it("says when auto-renew will stop because of a coupon", async () => {
    mockAutoRenew.mockReturnValue(true);
    mockQuote.mockImplementation(quoteResult({ duration_months: 3 }));
    const user = await openConfirm();

    await user.type(screen.getByLabelText("Coupon code"), "three");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(screen.getByText(/₹400 per month for 3 payments\. Auto-renew then stops/)).toBeInTheDocument();
  });

  it("explains why a plan above the automatic payment limit can't renew", async () => {
    mockAutoRenew.mockReturnValue(true);
    mockPackages.mockReturnValue({
      isLoading: false,
      error: null,
      data: [pkg({ id: "big", name: "BIG", price_paise: 1600000, prices: [cycle("YEARLY", {
        list_price_paise: 1600000, price_paise: 1600000, renewal_price_paise: 1600000, offer_tag: null,
      })] })],
    });
    const user = userEvent.setup();
    render(<PlanPicker ownerId="u1" ownerType="HEALER" onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Select Plan" }));

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText(/Auto-renew isn.t available above ₹15,000/)).toBeInTheDocument();
  });
});
