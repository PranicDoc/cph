import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import api from "@/lib/axios";
import type { CaseImportDetail, ReadValue } from "@/lib/caseImport";
import CaseImportScreen from "./CaseImportScreen";
import { CaseImportSheet } from "./CaseImportSheet";
import CaseImportsScreen from "./CaseImportsScreen";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const me = vi.hoisted(() => ({ data: { grants: { CASE: ["IMPORT"] } } }));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => me, useCan: () => () => true }));

const read = (field: string, value: string | null, sure: ReadValue["sure"] = "CLEAR"): ReadValue => ({
  field,
  value,
  sure,
  box: { page: 1, x: 0.1, y: 0.1, w: 0.4, h: 0.03 },
});

let detail: CaseImportDetail;
const ready = (): CaseImportDetail => ({
  id: "i1",
  fileName: "sunita.pdf",
  status: "READY",
  failureReason: null,
  caseId: null,
  pageImages: ["https://files.test/page-1.jpg"],
  values: [
    read("patient.firstName", "Sunita"),
    read("patient.lastName", "Patel"),
    read("patient.contact", "9000000041", "UNSURE"),
    read("case.details", "1. Migraine headache\nSwept twice."),
    read("symptom.1", "Headache"),
    read("session.1.number", "1"),
    read("session.1.date", "2024-06-03"),
    read("session.1.score.1", "8"),
    read("closing.continued", "no"),
  ],
  samePhone: [],
});

function show(ui = <Routes><Route path="/patients/import/:importId" element={<CaseImportScreen />} /></Routes>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/patients/import/i1"]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe("importing an old case", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    detail = ready();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.includes("protocols")
          ? [{ id: "p1", name: "Migraine headache", sourceBook: "", pageNumber: 84, protocolType: "PROTOCOL" }]
          : detail,
      })
    );
    // The server gives back what it kept, as checked.
    vi.mocked(api.put).mockImplementation((_url: string, body: unknown) => {
      const kept = (body as { values: Record<string, string> }).values;
      const others = detail.values.filter((v) => !(v.field in kept));
      detail = { ...detail, values: [...others, ...Object.entries(kept).map(([field, value]) => read(field, value, "CHECKED"))] };
      return Promise.resolve({ data: detail });
    });
  });

  it("walks from the values to a saved case", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { patientId: "p", caseId: "c9" } });
    const user = userEvent.setup();
    show();

    expect(await screen.findByDisplayValue("Sunita")).toBeInTheDocument();
    expect(screen.getByAltText("Phone on the sheet")).toBeInTheDocument();
    expect(screen.getByText("1 value to check in this step")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Phone is right" }));
    await user.click(screen.getByRole("button", { name: /Next: Case/ }));
    expect(vi.mocked(api.put).mock.calls[0][1]).toEqual({
      values: { "patient.contact": "9000000041", "case.protocols": "p1", "case.details": "Swept twice." },
    });

    expect(await screen.findByText("Migraine headache")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Next: Healings/ }));
    expect(await screen.findByDisplayValue("8")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Next: Closing/ }));
    await user.click(await screen.findByRole("button", { name: /Next: Save/ }));
    expect(await screen.findByText("Closed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save case" }));

    expect(await screen.findByText("The case is saved")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/api/v1/case-imports/i1/confirm", { patientId: null, newPatient: false });
    expect(screen.getByRole("link", { name: "Open the case" })).toHaveAttribute("href", "/cases/c9/summary");
  });

  it("can't be saved while a value is unchecked, or before a known patient is chosen", async () => {
    detail = { ...detail, samePhone: [{ patientId: "p7", name: "Sunita Patel", patientCode: "HA-7" }] };
    const user = userEvent.setup();
    show();
    await screen.findByDisplayValue("Sunita");
    for (const name of [/Next: Case/, /Next: Healings/, /Next: Closing/, /Next: Save/]) {
      await user.click(await screen.findByRole("button", { name }));
    }
    expect(await screen.findByText("1 value still needs your check")).toBeInTheDocument();
    expect(screen.getByText("You already have a patient with this phone number")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save case" })).toBeDisabled();
  });

  it("says what is wrong when the server refuses to save", async () => {
    detail.values = detail.values.map((v) => ({ ...v, sure: "CLEAR" }));
    vi.mocked(api.post).mockRejectedValue({ response: { status: 400, data: { detail: "Healing 1 needs a date" } } });
    const user = userEvent.setup();
    show();
    await screen.findByDisplayValue("Sunita");
    for (const name of [/Next: Case/, /Next: Healings/, /Next: Closing/, /Next: Save/, "Save case"]) {
      await user.click(await screen.findByRole("button", { name }));
    }
    expect(await screen.findByText("Healing 1 needs a date")).toBeInTheDocument();
  });

  it("explains a PDF that can't be read", async () => {
    detail = { ...detail, status: "FAILED", failureReason: "SCANNED", values: [], pageImages: [] };
    show();
    expect(await screen.findByText(/No page with the patient's details was found in this scan/)).toBeInTheDocument();
  });

  it("uploads only with a PDF and the patient's agreement", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: "i1" } });
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    show(
      <Routes>
        <Route path="/patients/import/:importId" element={<CaseImportSheet open onOpenChange={onOpenChange} />} />
        <Route path="/case-imports" element={<p>The imports page</p>} />
      </Routes>
    );
    const upload = screen.getByRole("button", { name: "Upload and read" });
    await user.upload(screen.getByLabelText("PDF"), new File(["%PDF-"], "old.pdf", { type: "application/pdf" }));
    expect(upload).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(upload);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(await screen.findByText("The imports page")).toBeInTheDocument();
    const body = vi.mocked(api.post).mock.calls[0][1] as FormData;
    expect((body.get("file") as File).name).toBe("old.pdf");
    expect(body.has("patientAgreed")).toBe(false);
  });

  it("opens the same upload from an empty imports page", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    const user = userEvent.setup();
    show(<CaseImportsScreen />);
    expect(await screen.findByText("Nothing waiting")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Import old case" }));
    expect(await screen.findByRole("button", { name: "Upload and read" })).toBeInTheDocument();
  });

  it("lists unfinished imports and removes one after asking", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [
        { id: "i1", fileName: "sunita.pdf", status: "READY", failureReason: null, toCheck: 3, createdAt: "2026-12-26T10:00:00Z" },
        { id: "i2", fileName: "photo.pdf", status: "FAILED", failureReason: "SCANNED", toCheck: 0, createdAt: "2026-12-26T09:00:00Z" },
      ],
    });
    vi.mocked(api.delete).mockResolvedValue({ data: null });
    const user = userEvent.setup();
    show(<CaseImportsScreen />);
    expect(await screen.findByText("3 values to check")).toBeInTheDocument();
    expect(screen.getByText(/No page with the patient's details was found in this scan/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove photo.pdf" }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/api/v1/case-imports/i2"));
  });
});
