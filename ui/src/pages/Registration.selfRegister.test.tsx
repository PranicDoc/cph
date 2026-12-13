import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import Registration from "./Registration";
import api from "../lib/axios";
import { emptyHealthValues, type HealthValues } from "../lib/patientHealth";

vi.mock("../lib/axios", () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));

// The form fields have their own tests; here each step is just its buttons.
vi.mock("../components/DynamicFormEngine", () => ({ DynamicFormEngine: () => null }));
vi.mock("./PatientHealthStep", () => ({
  default: ({ onContinue }: { onContinue: (value: HealthValues) => void }) => (
    <button type="button" onClick={() => onContinue({ ...emptyHealthValues(), complementaryDetails: "Yoga" })}>
      Next: declaration
    </button>
  ),
}));

const posts = () => (api.post as Mock).mock.calls.map(([url]) => url);

const renderSelfRegister = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/self-register"]}>
        <Registration />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const goToDeclaration = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: /save & next/i }));
  await user.click(await screen.findByRole("button", { name: /save & next/i }));
  await user.click(await screen.findByRole("button", { name: /next: declaration/i }));
};

describe("Registration through a link: the declaration is the last step", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.post as Mock).mockImplementation((url: string) =>
      Promise.resolve({ data: { id: url === "/api/v1/cases" ? "case-1" : "patient-1" } }),
    );
    (api.patch as Mock).mockResolvedValue({ data: {} });
  });

  it("saves nothing until the declaration is signed, then saves patient, case and health details", async () => {
    const user = userEvent.setup();
    renderSelfRegister();

    await goToDeclaration(user);
    expect(api.post).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /complete registration/i }));

    expect(await screen.findByText(/registration complete!/i)).toBeInTheDocument();
    expect(posts()).toEqual(["/api/v1/patients/self-register", "/api/v1/cases", "/api/v1/auth/clear-patient-session"]);
    expect((api.patch as Mock).mock.calls[0][0]).toBe("/api/v1/cases/self-service");
  });

  it("retries only the health details when the case already exists", async () => {
    (api.patch as Mock).mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    renderSelfRegister();

    await goToDeclaration(user);
    await user.click(screen.getByRole("button", { name: /complete registration/i }));
    await user.click(await screen.findByRole("button", { name: /complete registration/i }));

    expect(await screen.findByText(/registration complete!/i)).toBeInTheDocument();
    expect(posts().filter((url) => url === "/api/v1/cases")).toHaveLength(1);
    expect(api.patch).toHaveBeenCalledTimes(2);
  });
});
