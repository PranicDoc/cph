import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import GlobalConfigScreen from "./GlobalConfigScreen";

const state = vi.hoisted(() => ({ canEdit: true, result: {} as Record<string, unknown>, mutateAsync: vi.fn() }));
vi.mock("@/hooks/useMyPermissions", () => ({ useCan: () => () => state.canEdit }));
vi.mock("@/hooks/admin/useAdminGlobalConfig", () => ({
  useAdminGlobalConfig: () => state.result,
  useUpdateGlobalConfig: () => ({ mutateAsync: state.mutateAsync, isPending: false }),
}));

const entry = (key: string, value: string) => ({ config_key: key, config_value: value, description: `About ${key}`, updated_at: "2026-02-01T00:00:00Z" });

const renderPage = () => renderWithDataRouter([{ path: "/", element: <GlobalConfigScreen /> }]);

beforeEach(() => {
  state.canEdit = true;
  state.mutateAsync = vi.fn().mockResolvedValue(undefined);
  state.result = { data: [entry("session_cost", "2"), entry("free_monthly", "10")], isLoading: false, isError: false };
});

describe("GlobalConfigScreen", () => {
  it("lists each setting with its value", () => {
    renderPage();
    expect(screen.getByText("session_cost")).toBeInTheDocument();
    expect(screen.getByText("About free_monthly")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
  });

  it("saves one row's new value", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Edit session_cost" }));
    const field = screen.getByLabelText("Value for session_cost");
    await user.clear(field);
    await user.type(field, "3");
    await user.click(screen.getByRole("button", { name: "Save session_cost" }));
    expect(state.mutateAsync).toHaveBeenCalledWith({ key: "session_cost", value: "3" });
  });

  it("puts the old value back on cancel", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Edit session_cost" }));
    await user.type(screen.getByLabelText("Value for session_cost"), "9{Escape}");
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(state.mutateAsync).not.toHaveBeenCalled();
  });

  it("hides the edit buttons without permission", () => {
    state.canEdit = false;
    renderPage();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.getByText("You can view these settings but not change them.")).toBeInTheDocument();
  });

  it("shows an error when the settings fail to load", () => {
    state.result = { data: undefined, isLoading: false, isError: true };
    renderPage();
    expect(screen.getByText("Failed to load config.")).toBeInTheDocument();
  });
});
