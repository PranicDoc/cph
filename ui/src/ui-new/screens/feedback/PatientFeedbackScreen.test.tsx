import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import api from "@/lib/axios";
import PatientFeedbackScreen from "./PatientFeedbackScreen";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;

function renderForm(isFinal = false) {
  sessionStorage.setItem("feedbackToken", "tok");
  sessionStorage.setItem("feedbackCaseId", "case-1");
  sessionStorage.setItem("isFinalFeedback", String(isFinal));
  mPost.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith("init-feedback-session") ? { healingDate: "2026-10-08" } : {} }));
  mGet.mockResolvedValue({ data: { content: [{ caseSymptomId: "s1", name: "Headache" }] } });
  render(
    <MemoryRouter initialEntries={["/feedback"]}>
      <PatientFeedbackScreen />
    </MemoryRouter>
  );
}

describe("PatientFeedbackScreen (revamp)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("asks for at least one rating instead of sending nothing", async () => {
    const user = userEvent.setup();
    renderForm();
    await screen.findByText("Headache");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByText("Rate at least one symptom to send your feedback.")).toBeInTheDocument();
    expect(mPost).not.toHaveBeenCalledWith("/api/v1/sessions/case-1/feedback/symptoms", expect.anything());
  });

  it("sends the ratings and the comment, then thanks the patient", async () => {
    const user = userEvent.setup();
    renderForm(true);
    expect(await screen.findByRole("heading", { level: 1, name: "Final feedback" })).toBeInTheDocument();
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "3" } });
    await user.type(screen.getByRole("textbox", { name: "Comments" }), "Feeling lighter");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));

    await waitFor(() => expect(mPost).toHaveBeenCalledWith("/api/v1/sessions/case-1/feedback/symptoms", [expect.objectContaining({ caseSymptomId: "s1" })]));
    expect(mPost).toHaveBeenCalledWith("/api/v1/sessions/case-1/feedback/qualitative", expect.objectContaining({ feedbackType: "FINAL", feedbackText: "Feeling lighter" }));
    expect(await screen.findByRole("heading", { name: "Thank you" })).toBeInTheDocument();
  });

  it("sends a patient without a link to the expired page", async () => {
    render(
      <MemoryRouter initialEntries={["/feedback"]}>
        <PatientFeedbackScreen />
      </MemoryRouter>
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/unauthorized"));
  });
});
