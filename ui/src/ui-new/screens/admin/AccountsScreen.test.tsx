import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import AccountsScreen from "./AccountsScreen";

const state = vi.hoisted(() => ({ role: "SUPADM", calls: [] as unknown[][], result: {} as Record<string, unknown> }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: state.role } }) }));
vi.mock("@/hooks/admin/useAdminAccounts", () => ({
  useAdminAccounts: (...args: unknown[]) => {
    state.calls.push(args);
    return state.result;
  },
}));
vi.mock("@/components/admin/DeletedPatientsPanel", () => ({ DeletedPatientsPanel: () => null }));
vi.mock("@/components/admin/EraseHealerSheet", () => ({ EraseHealerSheet: () => null }));
vi.mock("@/components/admin/RefreshCacheSheet", () => ({ RefreshCacheSheet: () => null }));
vi.mock("@/ui-new/admin/CustomPlanSheet", () => ({ default: () => null }));

const account = (id: string, name: string | null, type = "HEALER") => ({
  id, owner_id: `owner-${id}-0000000000`, owner_type: type, owner_name: name, free_balance: 5, paid_balance: 40,
  plan_tier: "PRO", plan_expires_at: null, payg_enabled: false, created_at: "2026-01-01T00:00:00Z",
});

const renderPage = () =>
  renderWithDataRouter([
    { path: "/admin/accounts", element: <AccountsScreen /> },
    { path: "/admin/accounts/:type/:id/transactions", element: <p>Transactions page</p> },
  ], { initialEntries: ["/admin/accounts"] });

beforeEach(() => {
  state.role = "SUPADM";
  state.calls = [];
  state.result = { data: { content: [account("a1", "Asha"), account("a2", "Lotus Clinic", "CLINIC")], size: 20, totalElements: 2 }, isLoading: false, isError: false, refetch: vi.fn() };
});

describe("AccountsScreen", () => {
  it("lists accounts with their balances and plan", () => {
    renderPage();
    const table = screen.getByRole("table", { name: "Credit accounts" });
    expect(within(table).getByText("Asha")).toBeInTheDocument();
    expect(within(table).getByText("Lotus Clinic")).toBeInTheDocument();
    expect(within(table).getAllByText("Pro").length).toBeGreaterThan(0);
  });

  it("filters by account type and goes back to the first page", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("radio", { name: "Clinics" }));
    expect(state.calls.at(-1)).toEqual(["CLINIC", 0]);
  });

  it("opens an account's transactions from its row", async () => {
    const user = userEvent.setup();
    const { router } = renderPage();
    await user.click(screen.getAllByRole("button", { name: "Open transactions for Asha" })[0]);
    expect(router.state.location.pathname).toBe("/admin/accounts/HEALER/owner-a1-0000000000/transactions");
  });

  it("shows the super admin tools only to the super admin", () => {
    renderPage();
    expect(screen.getByRole("button", { name: /set custom plan/i })).toBeInTheDocument();
    state.role = "ADMIN";
    renderPage();
    expect(screen.getAllByRole("button", { name: /set custom plan/i })).toHaveLength(1);
  });

  it("offers a retry when the list fails", async () => {
    const refetch = vi.fn();
    state.result = { data: undefined, isLoading: false, isError: true, refetch };
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByText("This list didn't load")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });
});
