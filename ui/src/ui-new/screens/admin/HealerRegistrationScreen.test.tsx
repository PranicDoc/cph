import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import HealerRegistrationScreen from "./HealerRegistrationScreen";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: "SUPADM" } }) }));
const perms = vi.hoisted(() => ({ set: new Set<string>() }));
vi.mock("@/hooks/useMyPermissions", () => ({ useCan: () => (r: string, v: string) => perms.set.has(`${r}:${v}`) }));

import api from "@/lib/axios";

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;
const mPatch = api.patch as unknown as ReturnType<typeof vi.fn>;

const invite = (id: string, email: string, status: string) => ({
  id, email, role: "HEALER", status, createdAt: "2026-05-01T00:00:00Z", expiresAt: "2026-05-08T00:00:00Z", emailSent: true,
});
const healer = (id: string, fullName: string, active = true) => ({
  id, fullName, email: `${fullName.toLowerCase()}@x.org`, phone: null, role: "HEALER", healingLevel: null, active,
  createdAt: "2026-01-01T00:00:00Z", hasPassword: true, hasGoogleLinked: false,
});

const INVITES = [invite("i1", "asha@x.org", "PENDING"), invite("i2", "ravi@x.org", "ACCEPTED"), invite("i3", "old@x.org", "EXPIRED")];
const HEALERS = [healer("me", "Venkat"), healer("h1", "Asha"), healer("h2", "Gone", false)];

function stub(invites = INVITES, total = invites.length) {
  mGet.mockImplementation((url: string) => {
    if (url === "/api/admin/invites") return Promise.resolve({ data: { content: invites, totalElements: total, totalPages: Math.ceil(total / 20), number: 0, size: 20 } });
    if (url === "/api/v1/healers") return Promise.resolve({ data: HEALERS });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}

const renderPage = () => renderWithDataRouter([{ path: "/", element: <HealerRegistrationScreen /> }]);

beforeEach(() => {
  vi.clearAllMocks();
  perms.set = new Set(["HEALER_REG:CREATE", "HEALER_REG:UPDATE", "ACCOUNTS:READ", "ACCOUNTS:UPDATE"]);
  stub();
  mPost.mockResolvedValue({ data: invite("new", "new@x.org", "PENDING") });
  mPatch.mockResolvedValue({ data: healer("h1", "Asha", false) });
});

describe("HealerRegistrationScreen", () => {
  it("lists invites with their status", async () => {
    renderPage();
    await screen.findByText("old@x.org");
    const table = screen.getByRole("table", { name: "Invites" });
    expect(within(table).getByText("asha@x.org")).toBeInTheDocument();
    expect(within(table).getByText("Pending")).toBeInTheDocument();
    expect(within(table).getByText("Accepted")).toBeInTheDocument();
    expect(within(table).getByText("Expired")).toBeInTheDocument();
  });

  it("filters invites by status", async () => {
    renderPage();
    await screen.findByText("old@x.org");
    await userEvent.click(screen.getByRole("radio", { name: "Accepted" }));
    expect(screen.getByRole("radio", { name: "Accepted" })).toHaveAttribute("aria-checked", "true");
    const table = screen.getByRole("table", { name: "Invites" });
    expect(within(table).queryByText("asha@x.org")).not.toBeInTheDocument();
    expect(within(table).getByText("ravi@x.org")).toBeInTheDocument();
  });

  it("sends a new invite and clears the field", async () => {
    renderPage();
    const field = await screen.findByLabelText("Email address");
    await userEvent.type(field, "new@x.org");
    await userEvent.click(screen.getByRole("button", { name: "Send invite" }));
    await waitFor(() => expect(mPost).toHaveBeenCalledWith("/api/admin/invites", { email: "new@x.org" }));
    await waitFor(() => expect(field).toHaveValue(""));
  });

  it("checks the email before sending", async () => {
    renderPage();
    await userEvent.type(await screen.findByLabelText("Email address"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Send invite" }));
    expect(screen.getByText(/Enter an email address/)).toBeInTheDocument();
    expect(mPost).not.toHaveBeenCalled();
  });

  it("resends a pending invite and only offers it on open invites", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Resend invite to asha@x.org" }));
    await waitFor(() => expect(mPost).toHaveBeenCalledWith("/api/admin/invites/i1/resend"));
    expect(screen.getByRole("button", { name: "Resend invite to old@x.org" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resend invite to ravi@x.org" })).not.toBeInTheDocument();
  });

  it("asks before revoking an invite", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Revoke invite to asha@x.org" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("The invite sent to asha@x.org will stop working immediately.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm Revoke" }));
    await waitFor(() => expect(mPost).toHaveBeenCalledWith("/api/admin/invites/i1/revoke"));
  });

  it("shows a welcome when nothing has been sent", async () => {
    stub([]);
    renderPage();
    expect(await screen.findByText("No invites sent yet")).toBeInTheDocument();
  });

  it("pages through invites", async () => {
    stub(INVITES, 45);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Next page" }));
    await waitFor(() => expect(mGet).toHaveBeenCalledWith("/api/admin/invites", { params: { page: 1, size: 20 } }));
  });

  it("switches healer accounts on and off, but not your own", async () => {
    renderPage();
    expect(await screen.findByText("You")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deactivate Venkat/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activate Gone" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Deactivate Asha" }));
    await waitFor(() => expect(mPatch).toHaveBeenCalledWith("/api/v1/healers/h1/active", null, { params: { active: false } }));
  });

  it("hides what the admin may not do", async () => {
    perms.set = new Set();
    renderPage();
    await screen.findByText("old@x.org");
    expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Resend/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Healers" })).not.toBeInTheDocument();
    expect(mGet).not.toHaveBeenCalledWith("/api/v1/healers");
  });

  it("offers a retry when invites fail to load", async () => {
    mGet.mockImplementation((url: string) => (url === "/api/admin/invites" ? Promise.reject(new Error("boom")) : Promise.resolve({ data: HEALERS })));
    renderPage();
    expect(await screen.findByText(/loading your invite list/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });
});
