import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import TransactionsScreen from "./TransactionsScreen";

const state = vi.hoisted(() => ({ calls: [] as unknown[][], result: {} as Record<string, unknown> }));
vi.mock("@/hooks/admin/useAdminTransactions", () => ({
  useAdminTransactions: (...args: unknown[]) => {
    state.calls.push(args);
    return state.result;
  },
}));

const tx = (id: string, type: string, amount: number, notes: string | null) => ({
  id, type, amount, notes, balance_after: 100 + amount, created_at: "2026-03-02T00:00:00Z",
});

const renderPage = () =>
  renderWithDataRouter([{ path: "/admin/accounts/:ownerType/:ownerId/transactions", element: <TransactionsScreen /> }], {
    initialEntries: ["/admin/accounts/HEALER/h-42/transactions"],
  });

beforeEach(() => {
  state.calls = [];
  state.result = {
    data: { content: [tx("t1", "PURCHASE", 50, "Pro plan"), tx("t2", "DEDUCT", -2, "Session"), tx("t3", "MONTHLY_RESET", 10, null)], size: 20, totalElements: 3 },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  };
});

describe("TransactionsScreen", () => {
  it("loads the account from the address and lists its history", () => {
    renderPage();
    expect(state.calls[0]).toEqual(["HEALER", "h-42", 0]);
    const table = screen.getByRole("table", { name: "Transactions" });
    expect(within(table).getByText("Purchase")).toBeInTheDocument();
    expect(within(table).getByText("Monthly reset")).toBeInTheDocument();
    expect(within(table).getByText("+50")).toBeInTheDocument();
    expect(within(table).getByText("-2")).toBeInTheDocument();
  });

  it("filters to credits or debits on the page", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("radio", { name: "Debits" }));
    const table = screen.getByRole("table", { name: "Transactions" });
    expect(within(table).getByText("Session")).toBeInTheDocument();
    expect(within(table).queryByText("Pro plan")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Credits" }));
    expect(within(screen.getByRole("table", { name: "Transactions" })).queryByText("Session")).not.toBeInTheDocument();
  });

  it("links back to the accounts list", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Credit accounts" })).toHaveAttribute("href", "/admin/accounts");
  });
});
