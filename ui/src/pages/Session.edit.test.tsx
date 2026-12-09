import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import Session from "./Session";
import api from "../lib/axios";
import { toast } from "sonner";
import { buildSessionSchema } from "./schemas/sessionSchema";
import { splitClosureComments } from "@/hooks/useCaseClosure";

vi.mock("../hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/axios", () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => vi.fn(), useParams: () => ({ healingCaseId: "case-1" }) };
});

vi.mock("../context/PatientContext", () => ({
  usePatient: () => ({ selectPatient: vi.fn(), selectedPatient: null }),
}));

// The protocol catalog loads on its own; a test can make it arrive late by changing this and rerendering.
const catalog = vi.hoisted(() => ({ protocols: [] as unknown[] }));
vi.mock("../hooks/admin/useMasterData", () => ({
  useProtocols: () => ({ data: catalog.protocols }),
}));

// The wizard itself is covered elsewhere; here we only check which session it is opened with.
vi.mock("../components/HealingSession", () => ({
  HealingSessionWizard: ({ session }: { session?: { id: string } }) => (
    <div>wizard for {session ? session.id : "a new session"}</div>
  ),
}));

const pastSession = {
  id: "session-1",
  sessionNumber: 1,
  scans: [
    { id: "scan-pre", scanType: "PRE", readings: [{ id: "r1", chakraName: "Crown", energyLevel: "N", activationLevel: "N" }] },
    { id: "scan-post", scanType: "POST", readings: [{ id: "r2", chakraName: "Crown", energyLevel: "C", activationLevel: "N" }] },
  ],
};

const caseWithStatus = (status: string) => ({
  id: "case-1",
  patientId: "patient-1",
  status,
  medicalCondition: "Neck pain since 5 days",
  chiefComplaints: [{ id: "cc-1", problem: "Neck pain", durationValue: 5, durationUnit: "DAYS" }],
  symptoms: [],
  medications: [],
  labFindings: [],
  healingDetails: { protocolName: "Headache", bookReference: "", detailedProtocol: "", treatmentSteps: [] },
  healingSession: [pastSession],
});

function renderSession() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/session/case-1"]}>
        <Session />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(tree());
  return { ...result, rerenderSession: () => result.rerender(tree()) };
}

/** The Save button is on the last step of the case details. */
async function save(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /3\s*lab findings and more/i }));
  await user.click(screen.getByRole("button", { name: /^save$/i }));
}

/** The JSON part of the case PATCH sent last. */
async function lastPatchPayload(): Promise<Record<string, unknown>> {
  const form = (api.patch as Mock).mock.calls.at(-1)![1] as FormData;
  const blob = form.get("data") as Blob;
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
  });
  return JSON.parse(text);
}

describe("Session: a case can be edited on any status", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the edit pencil and Edit closure on a closed case", async () => {
    (api.get as any).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    renderSession();

    expect(await screen.findByRole("button", { name: /edit session/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit closure/i })).toBeInTheDocument();
  });

  it("has no Edit closure while the case is still active", async () => {
    (api.get as any).mockResolvedValue({ data: caseWithStatus("ACTIVE") });
    renderSession();

    expect(await screen.findByRole("button", { name: /edit session/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit closure/i })).not.toBeInTheDocument();
  });

  it("opens a past session in the wizard to correct it", async () => {
    const user = userEvent.setup();
    (api.get as any).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    renderSession();

    await user.click(await screen.findByText("Session 1"));
    await user.click(screen.getByRole("button", { name: /^edit$/i }));

    expect(screen.getByText("wizard for session-1")).toBeInTheDocument();
  });
});

describe("Session: an approved case asks before it is edited", () => {
  beforeEach(() => vi.clearAllMocks());

  const POPUP = "This case is approved. Editing it will dismiss the approval and you will need a new review.";

  function mockApproved() {
    (api.get as Mock).mockImplementation((url: string) =>
      url === "/api/v1/reviews/case-statuses"
        ? Promise.resolve({ data: [{ caseId: "case-1", status: "APPROVED", eligible: true, latestRevisionNo: 1 }] })
        : Promise.resolve({ data: caseWithStatus("CLOSED") })
    );
  }

  it("the edit pencil and a past session's Edit show the popup; Cancel keeps the case as it is", async () => {
    const user = userEvent.setup();
    mockApproved();
    renderSession();
    await screen.findByRole("button", { name: /edit session/i });
    await vi.waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/api/v1/reviews/case-statuses", { params: { caseIds: "case-1" } })
    );
    // Let the status answer settle into the query before clicking.
    await new Promise((r) => setTimeout(r, 0));

    await user.click(screen.getByRole("button", { name: /edit session/i }));
    expect(await screen.findByText(POPUP)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    // Still the read-only view: the pencil is there, no form was opened.
    expect(await screen.findByRole("button", { name: /edit session/i })).toBeInTheDocument();

    await user.click(screen.getByText("Session 1"));
    await user.click(screen.getByRole("button", { name: /^edit$/i }));
    expect(await screen.findByText(POPUP)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit and dismiss approval" }));
    expect(await screen.findByText("wizard for session-1")).toBeInTheDocument();
  });
});

describe("Session: saving case details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    catalog.protocols = [];
  });

  it("keeps the protocol's book page when the catalog loads after the case and the case is edited", async () => {
    // Prod, 10 Nov: a closed case was edited only to add a complementary treatment, but the save sent
    // advancedBookPg "" because the edit pencil restored a protocol selection built before the catalog loaded.
    const user = userEvent.setup();
    (api.get as Mock).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    (api.patch as Mock).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    const { rerenderSession } = renderSession();
    await screen.findByRole("button", { name: /edit session/i });

    catalog.protocols = [
      { id: "p-headache", name: "Headache", sourceBook: "Advanced Pranic Healing", pageNumber: 77, protocolType: "PROTOCOL" },
    ];
    rerenderSession();

    await user.click(screen.getByRole("button", { name: /edit session/i }));
    await save(user);

    expect(api.patch).toHaveBeenCalled();
    const payload = await lastPatchPayload();
    expect((payload.healingDetails as { protocols: unknown[] }).protocols).toEqual([{ protocolId: "p-headache" }]);
  });

  it("keeps the protocol's book page after editing is cancelled and started again", async () => {
    const user = userEvent.setup();
    (api.get as Mock).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    (api.patch as Mock).mockResolvedValue({ data: caseWithStatus("CLOSED") });
    const { rerenderSession } = renderSession();
    await screen.findByRole("button", { name: /edit session/i });

    catalog.protocols = [
      { id: "p-headache", name: "Headache", sourceBook: "Advanced Pranic Healing", pageNumber: 77, protocolType: "PROTOCOL" },
    ];
    rerenderSession();

    await user.click(screen.getByRole("button", { name: /edit session/i }));
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    await user.click(screen.getByRole("button", { name: /edit session/i }));
    await save(user);

    const again = await lastPatchPayload();
    expect((again.healingDetails as { protocols: unknown[] }).protocols).toEqual([{ protocolId: "p-headache" }]);
  });

  it("Save stores the details and returns to the view, which offers the next step", async () => {
    const user = userEvent.setup();
    (api.get as Mock).mockResolvedValue({ data: caseWithStatus("ACTIVE") });
    (api.patch as Mock).mockResolvedValue({ data: caseWithStatus("ACTIVE") });
    renderSession();

    await user.click(await screen.findByRole("button", { name: /edit session/i }));
    await save(user);

    expect(api.patch).toHaveBeenCalledWith("/api/v1/cases", expect.any(FormData), expect.anything());
    expect(await screen.findByRole("button", { name: /proceed to session/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
  });

  it("stays in edit mode when saving fails", async () => {
    const user = userEvent.setup();
    (api.get as Mock).mockResolvedValue({ data: caseWithStatus("ACTIVE") });
    (api.patch as Mock).mockRejectedValue(new Error("network"));
    renderSession();

    await user.click(await screen.findByRole("button", { name: /edit session/i }));
    await save(user);

    expect(await screen.findByRole("button", { name: /^save$/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /proceed to session/i })).not.toBeInTheDocument();
  });

  it("shows the server's reason when the save is refused, such as a lab file of the wrong type", async () => {
    const user = userEvent.setup();
    const detail = "notes.docx is not a PDF or an image (JPEG, PNG, GIF, WebP, HEIC, TIFF, BMP or AVIF)";
    (api.get as Mock).mockResolvedValue({ data: caseWithStatus("ACTIVE") });
    (api.patch as Mock).mockRejectedValue({ response: { status: 400, data: { detail } } });
    renderSession();

    await user.click(await screen.findByRole("button", { name: /edit session/i }));
    await save(user);

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(detail));
  });
});

describe("Case details form", () => {
  it("keeps medications and lab findings editable whatever the status", () => {
    const fields = buildSessionSchema([]).flatMap((section) => section.fields);
    expect(fields.find((f) => f.name === "medications")?.readOnly).toBeFalsy();
    expect(fields.find((f) => f.name === "labFindings")?.readOnly).toBeFalsy();
  });
});

describe("splitClosureComments", () => {
  it("separates the saved protocol line from the healer's comments", () => {
    expect(splitClosureComments("The patient is advised to follow: \nGeneral Sweeping, Energy Hygiene\n\nFully healed")).toEqual({
      protocolNames: "General Sweeping, Energy Hygiene",
      comments: "Fully healed",
    });
  });

  it("leaves comments without a protocol line untouched", () => {
    expect(splitClosureComments("Fully healed")).toEqual({ protocolNames: "", comments: "Fully healed" });
  });
});

describe("Session: protocol books for the case PDF", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    catalog.protocols = [
      { id: "basic", name: "Headache", sourceBook: "The Ancient Science and Art of Pranic Healing", pageNumber: 12, protocolType: "PROTOCOL" },
      { id: "advanced", name: "Headache", sourceBook: "Advanced Pranic Healing", pageNumber: 90, protocolType: "PROTOCOL" },
    ];
  });

  const withProtocols = (protocolName: string, protocols?: unknown[]) => ({
    ...caseWithStatus("CLOSED"),
    healingDetails: { protocolName, bookReference: "", detailedProtocol: "", treatmentSteps: [], protocols },
  });

  async function editAndSave(data: unknown) {
    const user = userEvent.setup();
    (api.get as Mock).mockResolvedValue({ data });
    (api.patch as Mock).mockResolvedValue({ data });
    renderSession();
    await user.click(await screen.findByRole("button", { name: /edit session/i }));
    // Read before saving: saving leaves the form, which removes the note with it.
    const noted = screen.queryByText(/protocols fit the case PDF/i) !== null;
    await save(user);
    return { noted, payload: await lastPatchPayload() };
  }

  it("sends the id of the picked protocol and leaves names and page numbers to the server", async () => {
    const picked = { protocolId: "advanced", protocolName: "Headache", bookReference: "Advanced Pranic Healing", pgNo: 90 };
    const { payload, noted } = await editAndSave(withProtocols("Headache", [picked]));

    expect((payload.healingDetails as { protocols: unknown[] }).protocols).toEqual([{ protocolId: "advanced" }]);
    expect(payload.healingDetails).not.toHaveProperty("protocolName");
    expect(payload).not.toHaveProperty("advancedBookPg");
    expect(noted).toBe(false);
  });

  it("notes that more than five protocols print smaller, and still saves them all", async () => {
    const names = ["Fever", "Cough", "Cold", "Stress", "Anxiety", "Insomnia"];
    const { payload, noted } = await editAndSave(withProtocols(names.join(", ")));

    expect(noted).toBe(true);
    const sent = (payload.healingDetails as { protocols: { protocolName: string }[] }).protocols;
    expect(sent.map((p) => p.protocolName)).toEqual(names);
  });
});
