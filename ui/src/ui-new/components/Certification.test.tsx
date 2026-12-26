import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "h1" } }) }));
vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import api from "@/lib/axios";
import { certificationAnswer, rememberAnswer, summarise, type CertificationOverview, type CertificationTarget } from "@/hooks/useCertification";
import { markLanguageAnswered } from "@/i18n/storage";
import { CertificationCard, CertificationPrompt, CertificationStrip } from "./Certification";

const get = vi.mocked(api.get);
const put = vi.mocked(api.put);

const ACPH: CertificationTarget = { level: "ACPH", basic: 10, advanced: 10, psychotherapy: 5, countFrom: null };
const progress: CertificationOverview["progress"] = [
  { type: "BASIC", closed: 12, inProgress: 0 },
  { type: "ADVANCED", closed: 6, inProgress: 3 },
  { type: "PSYCHOTHERAPY", closed: 2, inProgress: 1 },
  { type: "UNSORTED", closed: 1, inProgress: 0 },
];
const page = {
  content: [{ caseId: "c1", patientFirstName: "Sunita", patientLastName: "Patel", protocolName: "Asthma", closureDate: "2026-12-21" }],
  totalElements: 6,
};

function serve(overview: CertificationOverview) {
  get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith("/cases") ? page : overview }));
}

function show(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const QUESTION = "Which certification are you working towards?";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.cookie = "cert_target=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
  markLanguageAnswered("h1");
});

describe("summarise", () => {
  it("never lets extra cases of one type fill in for another", () => {
    expect(summarise(ACPH, progress)).toMatchObject({ done: 18, goal: 25, left: 7, extra: 2, reached: false, unsorted: 1 });
  });

  it("is reached only when every type is", () => {
    const all = progress.map((p) => ({ ...p, closed: 10 }));
    expect(summarise(ACPH, all)).toMatchObject({ done: 25, reached: true, extra: 5 });
  });
});

describe("the question at first sign-in", () => {
  it("asks a healer with no target, saves the answer and remembers it in the cookie", async () => {
    serve({ target: null, progress: [] });
    put.mockResolvedValue({ data: { target: ACPH, progress: [] } });
    show(<CertificationPrompt />);

    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByText(QUESTION)).not.toBeInTheDocument());
    expect(put).toHaveBeenCalledWith("/api/v1/certification", ACPH);
    expect(certificationAnswer("h1")).toBe("SET");
  });

  it("shows what comes next only once the question is answered", async () => {
    serve({ target: null, progress: [] });
    show(<CertificationPrompt>next in line</CertificationPrompt>);

    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
    expect(screen.queryByText("next in line")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ask me later" }));
    expect(await screen.findByText("next in line")).toBeInTheDocument();
  });

  it("makes no call once this browser holds the healer's answer", () => {
    rememberAnswer("h1", "SET");
    show(<CertificationPrompt />);
    expect(get).not.toHaveBeenCalled();
  });

  it("asks again when the cookie belongs to someone else", async () => {
    rememberAnswer("h2", "SET");
    serve({ target: null, progress: [] });
    show(<CertificationPrompt />);
    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
  });

  it("only restores the cookie when the target was already set on another device", async () => {
    serve({ target: ACPH, progress });
    show(<CertificationPrompt />);
    await waitFor(() => expect(certificationAnswer("h1")).toBe("SET"));
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
  });

  it("puts the question off without saving anything", async () => {
    serve({ target: null, progress: [] });
    show(<CertificationPrompt />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask me later" }));
    expect(certificationAnswer("h1")).toBe("LATER");
    expect(put).not.toHaveBeenCalled();
  });

  it("waits for the language question", async () => {
    localStorage.clear();
    serve({ target: null, progress: [] });
    show(<CertificationPrompt />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();

    markLanguageAnswered("h1");
    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
  });

  it("fills in the usual numbers, and won't save a target of no cases", async () => {
    serve({ target: null, progress: [] });
    show(<CertificationPrompt />);
    await userEvent.click(await screen.findByRole("radio", { name: /^CPH/ }));
    expect(screen.getByText("50 in total")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /^CPP/ }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "One more Basic case" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

describe("the tracker", () => {
  it("opens from the dashboard strip with extras, patients and cases it can't sort", async () => {
    serve({ target: ACPH, progress });
    show(<CertificationStrip />);
    await userEvent.click(await screen.findByRole("button", { name: "ACPH certification: 18 of 25 cases. View tracker" }));

    expect(screen.getByText("18 of 25 cases closed, 7 to go")).toBeInTheDocument();
    expect(screen.getByText("+2 extra")).toBeInTheDocument();
    expect(await screen.findByText("Sunita Patel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "See all 6 cases" })).toBeInTheDocument();
    expect(screen.getByText("1 closed case has no protocol book page, so it isn't counted.")).toBeInTheDocument();
  });

  it("leaves the dashboard alone, with no call, for a healer working towards none", () => {
    rememberAnswer("h1", "NONE");
    show(<CertificationStrip />);
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets a healer with no target set one from Profile", async () => {
    serve({ target: null, progress: [] });
    show(<CertificationCard />);
    await userEvent.click(await screen.findByRole("button", { name: "Set target" }));
    expect(screen.getByText(QUESTION)).toBeInTheDocument();
  });
});
