import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import SessionScreen from "./SessionScreen";
import api from "@/lib/axios";
import { toast } from "sonner";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigate, useParams: () => ({ healingCaseId: "case-1" }) };
});
vi.mock("@/context/PatientContext", () => ({
  usePatient: () => ({ selectPatient: vi.fn(), selectedPatient: { firstName: "Asha", lastName: "Rao", age: 41, gender: "Female" } }),
}));
vi.mock("@/hooks/admin/useMasterData", () => ({ useProtocols: () => ({ data: [] }) }));
vi.mock("@/components/HealingSession", () => ({ HealingSessionWizard: () => <p>The session form</p> }));

const neck = { id: "cc-1", problem: "Neck pain", durationValue: 5, durationUnit: "DAYS" };
const activeCase = {
  id: "case-1",
  patientId: "patient-1",
  status: "ACTIVE",
  chiefComplaints: [neck],
  symptoms: [{ symptomName: "Headache" }],
  medications: [],
  labFindings: [],
  healingDetails: { protocolName: "General cleansing", bookReference: "", detailedProtocol: "", treatmentSteps: [] },
  healingSession: [
    {
      id: "s-1",
      sessionNumber: 1,
      sessionDate: "2026-11-02",
      scans: [{ id: "scan-1", scanType: "PRE", readings: [{ id: "r-1", chakraName: "Crown", energyLevel: "Low", activationLevel: "Normal" }] }],
    },
  ],
};

vi.mock("@/hooks/useCreditAccount", () => ({ useCreditAccount: () => ({ data: { free_balance: 2, paid_balance: 10 } }) }));

function open(data: unknown) {
  (api.get as Mock).mockResolvedValue({ data });
  (api.patch as Mock).mockResolvedValue({ data });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SessionScreen />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe("SessionScreen (revamp)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the case, its past sessions and the next step", async () => {
    const user = open(activeCase);
    expect(await screen.findByRole("heading", { name: "Asha Rao" })).toBeInTheDocument();
    expect(screen.getByText("Headache")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Proceed to Session" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Complete case" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Session 1/ }));
    expect(await screen.findByText("Crown")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Complete case" }));
    expect(navigate).toHaveBeenCalledWith("/cases/case-1/close", expect.anything());
  });

  it("deletes a past session after asking", async () => {
    (api.delete as Mock).mockResolvedValue({});
    const user = open(activeCase);
    await user.click(await screen.findByRole("button", { name: /Session 1/ }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(api.delete).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Delete session" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/api/v1/sessions/s-1"));
  });

  it("uses a credit before the first new session of an imported case", async () => {
    (api.post as Mock).mockResolvedValue({ data: { ...activeCase, newSessionNeedsCredit: false } });
    const user = open({ ...activeCase, newSessionNeedsCredit: true });
    const proceed = await screen.findByRole("button", { name: "Proceed to Session" });

    await user.click(proceed);
    expect(await screen.findByText(/You have 12 left/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.post).not.toHaveBeenCalled();

    await user.click(proceed);
    await user.click(await screen.findByRole("button", { name: "Use 1 credit and continue" }));
    expect(await screen.findByText("The session form")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/api/v1/cases/case-1/unlock");
  });

  it("says when there is no credit for a new session", async () => {
    (api.post as Mock).mockRejectedValue({ response: { status: 402 } });
    const user = open({ ...activeCase, newSessionNeedsCredit: true });
    await user.click(await screen.findByRole("button", { name: "Proceed to Session" }));
    await user.click(await screen.findByRole("button", { name: "Use 1 credit and continue" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no credits left"), expect.anything()));
    expect(screen.getByRole("button", { name: "Proceed to Session" })).toBeInTheDocument();
  });

  it("opens a new case on its details form with the checklist", async () => {
    open({ ...activeCase, status: "DRAFT", healingSession: [], chiefComplaints: [], healingDetails: null });
    expect(await screen.findByRole("heading", { name: "New case" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Before you continue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("explains a locked case", async () => {
    (api.get as Mock).mockRejectedValue({ response: { status: 423 } });
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SessionScreen />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByText("This case is locked")).toBeInTheDocument();
  });
});
