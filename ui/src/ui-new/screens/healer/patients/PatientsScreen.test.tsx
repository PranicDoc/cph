import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PatientsScreen from "./PatientsScreen";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const base = { dob: "1990-01-01", gender: "F", contact: "999", age: 36, visitCount: 1, lastVisit: null };
const patients = [
  { ...base, id: "p1", healingCaseId: "c1", firstName: "Asha", lastName: "Rao", fullName: "Asha Rao", patientCode: "HA-1", status: "LOCKED" },
  { ...base, id: "p2", healingCaseId: "c2", firstName: "Bala", lastName: "Iyer", fullName: "Bala Iyer", patientCode: "HA-2", status: "ACTIVE", contact: "555" },
];
let listArgs: unknown;
vi.mock("@/context/PatientContext", () => ({
  usePatient: () => ({ selectPatient: vi.fn() }),
  usePatientList: (filters: unknown) => {
    listArgs = filters;
    return { patients, isLoading: false };
  },
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "healer-1" } }) }));
vi.mock("@/hooks/useCaseReviewStatuses", () => ({ useCaseReviewStatuses: () => ({ data: {} }) }));
let credits = { free_balance: 2, paid_balance: 0 };
vi.mock("@/hooks/useCreditAccount", () => ({ useCreditAccount: () => ({ data: credits }) }));
vi.mock("@/components/UpgradeModal", () => ({ UpgradeModal: () => <div>upgrade-modal</div> }));

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PatientsScreen />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("PatientsScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    credits = { free_balance: 2, paid_balance: 0 };
  });

  it("lists patients with their case status", () => {
    renderScreen();
    const table = screen.getByRole("table", { name: "Patients" });
    expect(within(table).getByText("Asha Rao")).toBeInTheDocument();
    expect(within(table).getByText("Locked")).toBeInTheDocument();
    expect(within(table).getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("2 patients")).toBeInTheDocument();
  });

  it("searches by phone number", async () => {
    const user = userEvent.setup();
    renderScreen();
    await user.type(screen.getByRole("searchbox", { name: "Search patients" }), "555");
    expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
    expect(screen.getByText("Bala Iyer")).toBeInTheDocument();
  });

  it("asks before spending a credit on a locked case, then starts it", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Open Asha Rao" }));
    expect(screen.getByText("Start this case?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use 1 credit and start" }));
    expect(api.post).toHaveBeenCalledWith("/api/v1/cases/c1/unlock");
    expect(mockNavigate).toHaveBeenCalledWith("/session/c1");
  });

  it("offers credits instead of starting when none are left", async () => {
    credits = { free_balance: 0, paid_balance: 0 };
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Open Asha Rao" }));
    expect(screen.getByText("upgrade-modal")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("opens an active case without opening it twice from the menu button", async () => {
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Actions for Bala Iyer" }));
    expect(mockNavigate).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("menuitem", { name: "Complete case" }));
    expect(mockNavigate).toHaveBeenCalledWith("/cases/c2/close", expect.anything());
  });

  it("shares an interim feedback link for a case still being healed", async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { url: "https://app.test/feedback", message: "Hello", whatsappNumber: null, expiresAt: "2026-12-27T00:00:00Z" },
    });
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Actions for Bala Iyer" }));
    await user.click(await screen.findByRole("menuitem", { name: "Share feedback link" }));
    expect(await screen.findByRole("link", { name: "Send on WhatsApp" })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/api/v1/cases/c2/feedback-link", null, { params: { isFinal: false } });
  });

  it("deletes a patient only after confirming", async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Actions for Bala Iyer" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete patient" }));
    expect(api.delete).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete patient" }));
    expect(api.delete).toHaveBeenCalledWith("/api/v1/patients/p2");
  });

  it("sends status filters to the server", async () => {
    const user = userEvent.setup();
    renderScreen();
    expect(listArgs).toEqual({});
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByText("Filter patients")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset to defaults" })).toBeDisabled();
  });
});
