import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import api from "@/lib/axios";
import { emptyHealthValues, type HealthValues } from "@/lib/patientHealth";
import RegistrationScreen from "./RegistrationScreen";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }));
// The schema fields have their own tests; here each step is its frame and buttons.
vi.mock("../../shared/SchemaForm", () => ({ SchemaForm: () => null }));
vi.mock("@/pages/PatientHealthStep", () => ({
  default: ({ onContinue }: { onContinue: (value: HealthValues) => void }) => (
    <button type="button" onClick={() => onContinue({ ...emptyHealthValues(), complementaryDetails: "Yoga" })}>
      Next: declaration
    </button>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const posts = () => (api.post as Mock).mock.calls.map(([url]) => url);

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/registration" element={<RegistrationScreen />} />
          <Route path="/self-register" element={<RegistrationScreen />} />
          <Route path="/patients" element={<p>patients-page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (api.post as Mock).mockImplementation((url: string) => Promise.resolve({ data: { id: url === "/api/v1/cases" ? "case-1" : "patient-1" } }));
  (api.patch as Mock).mockResolvedValue({ data: {} });
});

describe("RegistrationScreen (revamp)", () => {
  it("walks a healer through details, history and the declaration, then registers once", async () => {
    const user = userEvent.setup();
    renderAt("/registration");
    expect(screen.getByRole("heading", { level: 1, name: "New patient" })).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText("Step 2 of 4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText("Step 3 of 4")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Sign and register" }));
    await waitFor(() => expect(posts()).toEqual(["/api/v1/patients/register"]));
    expect(await screen.findByText("patients-page")).toBeInTheDocument();
  });

  it("goes back to the step with the field the server refused, with its own message", async () => {
    const { toast } = await import("sonner");
    (api.post as Mock).mockRejectedValue({
      response: { status: 400, data: { detail: "First name is required", errors: { "patient.firstName": "First name is required" } } },
    });
    const user = userEvent.setup();
    renderAt("/registration");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await user.click(await screen.findByRole("button", { name: "Save and continue" }));
    await user.click(await screen.findByRole("button", { name: "Sign and register" }));
    expect(await screen.findByText("Step 1 of 4")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("First name is required", expect.anything());
  });

  it("Cancel on the first step goes back to patients", async () => {
    const user = userEvent.setup();
    renderAt("/registration");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("patients-page")).toBeInTheDocument();
  });

  it("frames the patient's own link and saves patient, case and health details only once signed", async () => {
    const user = userEvent.setup();
    renderAt("/self-register");
    expect(await screen.findByRole("heading", { level: 1, name: "Register with your healer" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await user.click(await screen.findByRole("button", { name: "Save and continue" }));
    await user.click(await screen.findByRole("button", { name: "Next: declaration" }));
    expect(api.post).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Complete registration" }));
    expect(await screen.findByRole("heading", { name: "Registration complete" })).toBeInTheDocument();
    expect(posts()).toEqual(["/api/v1/patients/self-register", "/api/v1/cases", "/api/v1/auth/clear-patient-session"]);
    expect(api.patch).toHaveBeenCalledTimes(1);
  });
});
