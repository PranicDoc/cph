import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import api from "@/lib/axios";
import { FeedbackLinkSheet } from "./FeedbackLinkSheet";

vi.mock("@/lib/axios", () => ({ default: { post: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const target = { caseId: "c1", patientName: "Asha Rao", isFinal: true };
const link = {
  url: "https://app.test/feedback?token=t&caseId=c1&final=true",
  message: "Hello, please log your feedback. https://app.test/feedback?token=t&caseId=c1&final=true",
  whatsappNumber: "+919999999999" as string | null,
  expiresAt: "2026-12-27T00:00:00Z",
};

describe("FeedbackLinkSheet", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the patient's WhatsApp chat with the whole message", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: link });
    render(<FeedbackLinkSheet target={target} onClose={vi.fn()} />);

    const send = await screen.findByRole("link", { name: "Send on WhatsApp" });
    const href = new URL(send.getAttribute("href")!);
    expect(href.origin + href.pathname).toBe("https://wa.me/919999999999");
    expect(href.searchParams.get("text")).toBe(link.message);
    expect(screen.getByLabelText("Feedback link")).toHaveValue(link.url);
    expect(api.post).toHaveBeenCalledWith("/api/v1/cases/c1/feedback-link", null, { params: { isFinal: true } });
  });

  it("lets the healer pick the chat when the patient has no valid number", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { ...link, whatsappNumber: null } });
    render(<FeedbackLinkSheet target={target} onClose={vi.fn()} />);
    const send = await screen.findByRole("link", { name: "Send on WhatsApp" });
    expect(send.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it("closes and says why when the link cannot be made", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("no"));
    const onClose = vi.fn();
    render(<FeedbackLinkSheet target={target} onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalled();
  });

  it("asks for nothing while closed", () => {
    render(<FeedbackLinkSheet target={null} onClose={vi.fn()} />);
    expect(api.post).not.toHaveBeenCalled();
  });
});
