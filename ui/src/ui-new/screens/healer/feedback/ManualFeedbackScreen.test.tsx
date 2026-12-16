import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ManualFeedbackScreen from "./ManualFeedbackScreen";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";

vi.mock("@/hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("@/lib/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
const view = vi.hoisted(() => ({ isNewView: false }));
vi.mock("@/ui-version", () => ({ useUiVersion: () => view }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import api from "@/lib/axios";
import { toast } from "sonner";

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;

let sessions: { id: string; sessionNumber: number; sessionDate: string }[] = [];
let recorded: unknown = { interims: [], finalFeedbackText: null };

function renderPage() {
  mGet.mockImplementation((url: string) =>
    Promise.resolve(
      url.startsWith("/api/v1/sessions/case/")
        ? { data: sessions }
        : url === "/api/v1/cases/case-1/feedback"
          ? { data: recorded }
          : { data: { content: [{ caseSymptomId: "s1", name: "Headache" }] } }
    )
  );
  return renderWithDataRouter(
    [
      { path: "/cases/:healingCaseId/feedback", element: <ManualFeedbackScreen /> },
      { path: "/patients", element: <div>patients-page</div> },
    ],
    { initialEntries: ["/cases/case-1/feedback"] }
  );
}

const twoSessions = () => [
  { id: "sess-1", sessionNumber: 1, sessionDate: "2026-10-01" },
  { id: "sess-2", sessionNumber: 2, sessionDate: "2026-10-08" },
];

describe("ManualFeedbackScreen (revamp)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessions = [];
    recorded = { interims: [], finalFeedbackText: null };
  });

  it("waits for a session, then saves its ratings and comment", async () => {
    sessions = twoSessions();
    mPost.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Select the session first, then fill in the feedback.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save feedback" })).toBeDisabled();

    await user.click(await screen.findByLabelText("Session"));
    await user.click(await screen.findByRole("option", { name: /Session 2/ }));
    expect(screen.getByLabelText("Healing date")).toHaveValue("2026-10-08");

    fireEvent.change(await screen.findByRole("slider"), { target: { value: "4" } });
    await user.type(screen.getByRole("textbox", { name: "Comments" }), "Sleeping better");
    await user.click(screen.getByRole("button", { name: "Save feedback" }));

    await waitFor(() =>
      expect(mPost).toHaveBeenCalledWith(
        "/api/v1/cases/case-1/feedback",
        expect.objectContaining({ feedbackType: "INTERIM", sessionId: "sess-2", feedbackText: "Sleeping better" })
      )
    );
    expect(toast.success).toHaveBeenCalledWith("Feedback saved");
  });

  it("asks for the final comment before saving final feedback", async () => {
    sessions = twoSessions();
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("radio", { name: "Final" }).catch(() => screen.findByRole("button", { name: "Final" })));
    expect(screen.queryByLabelText("Session")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save feedback" }));
    expect(await screen.findByText("Add the final feedback comment.")).toBeInTheDocument();
    expect(mPost).not.toHaveBeenCalled();
  });

  it("opens saved interim feedback for editing", async () => {
    sessions = twoSessions();
    recorded = { interims: [{ sessionId: "sess-1", feedbackText: "Calmer", ratings: [] }], finalFeedbackText: null };
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByLabelText("Session"));
    await user.click(await screen.findByRole("option", { name: /Session 1/ }));
    expect(await screen.findByDisplayValue("Calmer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update feedback" })).toBeInTheDocument();
  });
});
