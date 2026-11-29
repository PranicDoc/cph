import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockPurchase, mockPackages, mockOnline } = vi.hoisted(() => ({
  mockOnline: vi.fn(() => true),
  mockPurchase: vi.fn(),
  mockPackages: vi.fn(),
}));

vi.mock("../hooks/useRazorpayCheckoutEnabled", () => ({ useRazorpayCheckoutEnabled: () => mockOnline() }));
vi.mock("../ui-version", () => ({ useUiVersion: () => ({ isNewView: false }) }));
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
    const buttons = () => screen.getAllByRole("button").filter((b) => /upgrade|buy|select|start|get/i.test(b.textContent ?? ""));
    mockPurchase.mockClear();
    await user.click(buttons()[0]);
    await user.click(buttons()[0]);
    await user.click(buttons()[1]);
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
