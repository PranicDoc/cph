import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PatientEditScreen from "./PatientEditScreen";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";

vi.mock("@/hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
const view = vi.hoisted(() => ({ isNewView: false }));
vi.mock("@/ui-version", () => ({ useUiVersion: () => view }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import api from "@/lib/axios";
import { toast } from "sonner";

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPut = api.put as unknown as ReturnType<typeof vi.fn>;

const patient = {
  id: "p-1",
  firstName: "Asha",
  lastName: "Rao",
  dob: "1990-04-02",
  gender: "F",
  maritalStatus: "MARRIED",
  email: "asha@example.com",
  contact: "+911111111111",
  occupation: "Teacher",
  addressLine1: "12 Lake Road",
  addressLine2: null,
  city: "Pune",
  state: "MH",
  zip: "411001",
};

const history = {
  generalHealth: "GOOD",
  diet: "MIXED",
  exercise: "YOGA,WALKING",
  exerciseFrequency: "WEEKLY",
  hypertension: true,
  giIssues: false,
  stressDepressionAnxiety: false,
  pregnant: false,
  cancer: false,
  cancerLocation: null,
  cancerDetails: null,
  additionalNotes: "Knee pain",
};

type DeclarationReply = { declarationDate: string | null; exists: boolean; editable: boolean } | "fails";

function renderPage(
  historyReply: "ok" | "none" = "ok",
  declarationReply: DeclarationReply = { declarationDate: "2026-08-15", exists: true, editable: true }
) {
  mGet.mockImplementation((url: string) => {
    if (url.endsWith("/declaration-date")) {
      return declarationReply === "fails"
        ? Promise.reject({ response: { status: 500 } })
        : Promise.resolve({ data: declarationReply });
    }
    return url.endsWith("/medical-history")
      ? historyReply === "ok"
        ? Promise.resolve({ data: history })
        : Promise.reject({ response: { status: 404 } })
      : Promise.resolve({ data: patient });
  });
  return renderWithDataRouter(
    [
      { path: "/patients/:id/edit", element: <PatientEditScreen /> },
      { path: "/patients", element: <div>patients-page</div> },
    ],
    { initialEntries: ["/patients/p-1/edit"] }
  );
}

describe("PatientEditScreen (revamp)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the patient and saves only the changed history", async () => {
    mPut.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByDisplayValue("Knee pain")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Edit medical history" })).toBeInTheDocument();
    expect(screen.getAllByText("Asha Rao").length).toBeGreaterThan(0);

    await user.type(screen.getByDisplayValue("Knee pain"), " worse");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(mPut).toHaveBeenCalledWith("/api/v1/patients/p-1/medical-history", expect.objectContaining({ additionalNotes: "Knee pain worse" }))
    );
    expect(await screen.findByText("patients-page")).toBeInTheDocument();
  });

  it("keeps the page and reports the server's reason when the save fails", async () => {
    mPut.mockRejectedValue({ response: { data: { detail: "Medical history is invalid" } } });
    const user = userEvent.setup();
    renderPage();
    await user.type(await screen.findByDisplayValue("Knee pain"), " worse");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Medical history is invalid", expect.anything()));
    expect(screen.queryByText("patients-page")).not.toBeInTheDocument();
  });

  it("starts from a blank history when none was saved", async () => {
    renderPage("none", { declarationDate: null, exists: false, editable: false });
    expect(await screen.findByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Knee pain")).not.toBeInTheDocument();
  });

  it("Cancel goes back to the patients list", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByDisplayValue("Knee pain");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("patients-page")).toBeInTheDocument();
    expect(mPut).not.toHaveBeenCalled();
  });
});
