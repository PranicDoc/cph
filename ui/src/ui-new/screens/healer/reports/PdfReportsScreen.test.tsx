import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { EventStreamProvider } from "@/context/EventStreamProvider";
import PdfReportsScreen from "./PdfReportsScreen";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), defaults: { baseURL: "" } }, refreshSession: vi.fn() }));
vi.mock("@/hooks/useCaseReviewStatuses", () => ({ useCaseReviewStatuses: () => ({ data: undefined }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/PatientContext", () => ({
  usePatient: () => ({
    patients: [
      { healingCaseId: "c1", fullName: "Asha Rao" },
      { healingCaseId: "c2", fullName: "Bala Iyer" },
    ],
  }),
}));

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readyState = 0;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  private listeners = new Map<string, ((e: MessageEvent) => void)[]>();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  close() {}
  emit(type: string, data: unknown) {
    const event = new MessageEvent(type, { data: JSON.stringify(data) });
    (this.listeners.get(type) ?? []).forEach((fn) => fn(event));
  }
}

const page = (ids: string[], positionAt: string | null = null) => ({
  data: { data: { content: ids.map((id) => ({ healingCaseId: id, fileUrl: `f-${id}`, completedAt: "2026-11-15T10:00:00Z" })), positionAt } },
});
const pdfCalls = () => vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).startsWith("/api/v1/cases/pdfs"));

function renderScreen() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <EventStreamProvider enabled>
          <PdfReportsScreen />
        </EventStreamProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("PdfReportsScreen", () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.mocked(api.get).mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists reports with the patient's name and a download button", async () => {
    vi.mocked(api.get).mockResolvedValue(page(["c1", "c2"]));
    renderScreen();
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download Bala Iyer's report" })).toBeInTheDocument();
  });

  it("filters on the device once every page is loaded", async () => {
    vi.mocked(api.get).mockResolvedValue(page(["c1", "c2"]));
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Asha Rao");
    await user.type(screen.getByRole("searchbox", { name: "Search reports" }), "bala");
    expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
    expect(pdfCalls()).toHaveLength(1);
  });

  it("offers a retry when the list fails to load", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("down")).mockResolvedValue(page(["c1"]));
    const user = userEvent.setup();
    renderScreen();
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
  });

  it("reloads from the top when a PDF finishes", async () => {
    vi.mocked(api.get).mockResolvedValue(page(["c1"]));
    renderScreen();
    await screen.findByText("Asha Rao");
    vi.mocked(api.get).mockResolvedValue(page(["c2", "c1"]));
    act(() => FakeEventSource.instances[0].emit("pdf-ready", { caseId: "c2", jobId: "j" }));
    await waitFor(() => expect(screen.getByText("Bala Iyer")).toBeInTheDocument());
    expect(String(pdfCalls().at(-1)?.[0])).not.toContain("scrollPosition");
  });

  it("loads the next page from the cursor", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(page(["c1"], "cur-1")).mockResolvedValue(page(["c2"]));
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Asha Rao");
    await user.click(screen.getByRole("button", { name: "Load more reports" }));
    expect(await screen.findByText("Bala Iyer")).toBeInTheDocument();
    expect(String(pdfCalls().at(-1)?.[0])).toContain("scrollPosition=cur-1");
  });
});
