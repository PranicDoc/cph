import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Patients from "./Patients";
import api from "../lib/axios";

vi.mock("../lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const held = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("../hooks/useMyPermissions", () => ({
  useMyPermissions: () => ({ data: undefined }),
  useCan: () => (resource: string, verb: string) => held.permissions.includes(`${resource}:${verb}`),
}));
vi.mock("../context/PatientContext", () => ({
  usePatient: () => ({ selectPatient: vi.fn() }),
  usePatientList: () => ({ patients: [], isLoading: false }),
}));
vi.mock("../ui-version", () => ({ useUiVersion: () => ({ isNewView: false }) }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "healer-1" } }) }));
vi.mock("../hooks/useCreditAccount", () => ({ useCreditAccount: () => ({ data: { free_balance: 1, paid_balance: 0 } }) }));

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Patients />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Patients: importing an old case", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [] });
  });

  it("offers it to a healer whose role grants Cases: Import", async () => {
    held.permissions = ["CASE:IMPORT"];
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Import old case" }));
    expect(await screen.findByRole("button", { name: "Upload and read" })).toBeInTheDocument();
  });

  it("hides it, and asks the server for nothing, without that permission", () => {
    held.permissions = ["CASE:READ"];
    show();
    expect(screen.queryByRole("button", { name: "Import old case" })).not.toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls.some(([url]) => String(url).includes("case-imports"))).toBe(false);
  });
});
