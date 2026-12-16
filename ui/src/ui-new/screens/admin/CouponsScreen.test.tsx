import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import type { Coupon } from "@/lib/coupons";
import CouponsScreen from "./CouponsScreen";

const state = vi.hoisted(() => ({
  perms: new Set<string>(),
  coupons: [] as unknown[],
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/hooks/useMyPermissions", () => ({ useCan: () => (r: string, v: string) => state.perms.has(`${r}:${v}`) }));
vi.mock("@/hooks/admin/useAdminPackages", () => ({ useAdminPackages: () => ({ data: [{ id: "p1", name: "Pro" }] }) }));
vi.mock("@/hooks/admin/useCoupons", () => ({
  useCoupons: () => ({ data: state.coupons, isLoading: false, isError: false, refetch: vi.fn() }),
  useSaveCoupon: () => ({ mutate: state.save, isPending: false }),
  useDeleteCoupon: () => ({ mutate: state.remove, isPending: false }),
}));

const coupon = (id: string, code: string, extra: Partial<Coupon> = {}): Coupon => ({
  id, code, discount_type: "PERCENT", discount_value: 20, max_discount_paise: null, valid_from: null, expires_at: null,
  duration_months: 0, active: true, max_redemptions: 100, per_account_limit: null, billing_cycles: [], package_ids: [], uses: 3, ...extra,
});

const renderPage = () => renderWithDataRouter([{ path: "/", element: <CouponsScreen /> }]);

beforeEach(() => {
  state.perms = new Set(["PACKAGES:CREATE", "PACKAGES:UPDATE", "PACKAGES:DELETE"]);
  state.coupons = [coupon("c1", "WELCOME20"), coupon("c2", "OLDCODE", { active: false })];
  state.save = vi.fn();
  state.remove = vi.fn();
});

describe("CouponsScreen", () => {
  it("lists coupons with their uses and status", () => {
    renderPage();
    const table = screen.getByRole("table", { name: "Coupons" });
    expect(within(table).getByText("WELCOME20")).toBeInTheDocument();
    expect(within(table).getAllByText("3 / 100").length).toBeGreaterThan(0);
  });

  it("checks the code before saving a new coupon", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "New coupon" }));
    const dialog = await screen.findByRole("dialog", { name: "New coupon" });
    await user.type(within(dialog).getByLabelText(/^Code/), "x!");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Use 3 to 32 letters, digits or '-'.")).toBeInTheDocument();
    expect(state.save).not.toHaveBeenCalled();
  });

  it("saves a valid new coupon", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "New coupon" }));
    const dialog = await screen.findByRole("dialog", { name: "New coupon" });
    await user.type(within(dialog).getByLabelText(/^Code/), "SPRING-10");
    await user.type(within(dialog).getByLabelText(/^Percent off/), "10");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ code: "SPRING-10", value: "10", type: "PERCENT" }));
  });

  it("asks before deleting a coupon", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getAllByRole("button", { name: "Delete WELCOME20" })[0]);
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Delete permanently" }));
    expect(state.remove).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("hides the buttons the user may not use", () => {
    state.perms = new Set();
    renderPage();
    expect(screen.queryByRole("button", { name: "New coupon" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit WELCOME20" })).not.toBeInTheDocument();
  });
});
