import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import CaseSummaryScreen from "./CaseSummaryScreen";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn() } }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useParams: () => ({ healingCaseId: "case-1" }) };
});

const summary = {
  patientFirstName: "Asha",
  patientLastName: "Rao",
  gender: "Female",
  caseId: "case-1",
  caseCreatedAt: "2026-10-01T10:00:00Z",
  declarationDate: "2026-10-01",
  chiefComplaints: [],
  symptoms: [{ id: "sym-1", symptomName: "Headache", resolved: true }],
  medications: [{ id: "m-1", medicationName: "Paracetamol", dosage: "500 mg", morningDose: true }],
  sessions: [
    {
      id: "s-1",
      sessionNumber: 1,
      sessionDate: "2026-10-02",
      status: "COMPLETED",
      scans: [{ id: "scan-1", scanType: "PRE", readings: [{ id: "r-1", chakraName: "Crown", energyLevel: "Low", activationLevel: "Normal" }] }],
      symptomFeedbacks: [{ id: "f-1", caseSymptomId: "sym-1", rating: 8 }],
      qualitativeFeedbacks: [{ id: "q-1", feedbackType: "FINAL", feedbackText: "Much better" }],
    },
  ],
  closure: { closureDate: "2026-11-01", healingCount: 1, isHealingContinued: false, additionalComments: "All good" },
};

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CaseSummaryScreen />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe("CaseSummaryScreen (revamp)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the whole case with its sessions", async () => {
    (api.get as Mock).mockResolvedValue({ data: { data: summary } });
    const user = open();
    expect(await screen.findByRole("heading", { name: "Case summary" })).toBeInTheDocument();
    expect(screen.getAllByText("Closed").length).toBeGreaterThan(1);
    expect(screen.getByText("All good")).toBeInTheDocument();
    expect(screen.getAllByText("Paracetamol").length).toBeGreaterThan(0);
    expect(screen.getByText("Headache, resolved")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Session 1/ }));
    expect(await screen.findByText("Much better")).toBeInTheDocument();
    expect(screen.getByText("Headache: 8/10")).toBeInTheDocument();
  });

  it("says so when the summary cannot load", async () => {
    (api.get as Mock).mockRejectedValue(new Error("down"));
    open();
    expect(await screen.findByText("Could not load the case summary")).toBeInTheDocument();
  });
});
