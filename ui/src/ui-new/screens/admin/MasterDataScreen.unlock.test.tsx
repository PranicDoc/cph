import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import MasterDataScreen from "./MasterDataScreen";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "healer-1", role: "HEALER" }, isAuthenticated: true }),
}));

const { systemColor, query, mutation } = vi.hoisted(() => ({
  systemColor: { id: "c1", name: "Green", code: "GREEN", colorHex: "#00ff00", properties: [], healerId: null },
  query: (data: unknown) => ({ data, isLoading: false, isError: false, refetch: () => {} }),
  mutation: () => ({ mutate: () => {}, mutateAsync: async () => {}, isPending: false }),
}));

vi.mock("@/hooks/admin/useMasterData", () => ({
  usePranaColors: () => query([systemColor]),
  useChakras: () => query([]),
  useProtocolsPage: () => query({ content: [], totalElements: 0, totalPages: 0, page: 0, size: 50, last: true }),
  useProtocolImportJobs: () => query([]),
  useChakraColorGroupsForProtocol: () => query([]),
  useCreateColor: mutation,
  useUpdateColor: mutation,
  useDeleteColor: mutation,
  useCreateChakra: mutation,
  useUpdateChakra: mutation,
  useDeleteChakra: mutation,
  useCreateProtocol: mutation,
  useUpdateProtocol: mutation,
  useDeleteProtocol: mutation,
  useSubmitProtocolImport: mutation,
  useAddProtocolChakraColors: mutation,
  useUpdateProtocolChakraColor: mutation,
  useDeleteProtocolChakraColor: mutation,
  useWipeMasterData: mutation,
}));

const grants = { MASTER_DATA_COLORS: ["READ", "UPDATE", "DELETE", "ELEVATE"] };
let elevations: Record<string, string> = {};

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MasterDataScreen />
    </QueryClientProvider>
  );
}

describe("Master data (new look): unlock shared entries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    elevations = {};
    (api.get as Mock).mockImplementation(() => Promise.resolve({ data: { grants, elevations } }));
  });

  it("locks a system row until shared entries are unlocked, then allows editing but not deleting", async () => {
    const user = userEvent.setup();
    (api.post as Mock).mockImplementation(() => {
      elevations = { MASTER_DATA_COLORS: new Date(Date.now() + 10 * 60_000).toISOString() };
      return Promise.resolve({ data: {} });
    });
    renderPage();

    const unlock = await screen.findByRole("button", { name: /unlock shared entries/i });
    expect(screen.getAllByRole("img", { name: "Green is shared and locked" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Edit Green" })).not.toBeInTheDocument();
    await user.click(unlock);

    const sheet = await screen.findByRole("dialog", { name: "Unlock shared entries" });
    await user.type(within(sheet).getByLabelText(/password/i), "secret");
    await user.click(within(sheet).getByRole("button", { name: /^unlock$/i }));

    expect(api.post).toHaveBeenCalledWith("/api/v1/masterdata/colors/elevation", { password: "secret" });
    expect(await screen.findByText(/unlocked · 10 min left/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Green" })).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Delete Green" })).not.toBeInTheDocument();
  });

  it("shows why a wrong password did not unlock", async () => {
    const user = userEvent.setup();
    (api.post as Mock).mockRejectedValue({ response: { status: 400, data: { detail: "Password is incorrect" } } });
    renderPage();

    await user.click(await screen.findByRole("button", { name: /unlock shared entries/i }));
    const sheet = await screen.findByRole("dialog", { name: "Unlock shared entries" });
    await user.type(within(sheet).getByLabelText(/password/i), "wrong");
    await user.click(within(sheet).getByRole("button", { name: /^unlock$/i }));

    expect(await within(sheet).findByText("Password is incorrect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Green" })).not.toBeInTheDocument();
  });

  it("offers no unlock without the ELEVATE permission", async () => {
    (api.get as Mock).mockResolvedValue({ data: { grants: { MASTER_DATA_COLORS: ["READ", "UPDATE"] } } });
    renderPage();

    expect(await screen.findAllByText("Green")).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: /unlock shared entries/i })).not.toBeInTheDocument();
  });
});
