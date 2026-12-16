import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";
import LegalDocumentsScreen from "./LegalDocumentsScreen";

const state = vi.hoisted(() => ({
  role: "ADMIN",
  perms: new Set(["LEGAL_DOCUMENTS:CREATE", "LEGAL_DOCUMENTS:UPDATE"]),
  typesError: false,
  types: [] as unknown[],
  versions: [] as unknown[],
  publish: vi.fn(),
  create: vi.fn(),
  toggleMandatory: vi.fn(),
  toggleActive: vi.fn(),
  includeInactive: [] as boolean[],
}));

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: state.role } }) }));
vi.mock("@/hooks/useMyPermissions", () => ({
  useCan: () => (resource: string, verb: string) => state.perms.has(`${resource}:${verb}`),
}));
vi.mock("@/hooks/admin/useLegalDocuments", () => ({
  useConsentTypes: (includeInactive: boolean) => {
    state.includeInactive.push(includeInactive);
    return { data: state.types, isLoading: false, isError: state.typesError };
  },
  useActivePolicyVersions: () => ({ data: state.versions, isLoading: false, isError: false }),
  usePublishPolicyVersion: () => ({ mutateAsync: state.publish, isPending: false }),
  useCreateConsentType: () => ({ mutateAsync: state.create, isPending: false }),
  useToggleConsentTypeMandatory: () => ({ mutate: state.toggleMandatory, isPending: false }),
  useToggleConsentTypeActive: () => ({ mutate: state.toggleActive, isPending: false }),
}));

const type = (key: string, label: string, extra: Partial<{ systemDefined: boolean; mandatory: boolean; active: boolean }> = {}) => ({
  id: `id-${key}`,
  key,
  label,
  mandatory: true,
  active: true,
  systemDefined: true,
  createdAt: "2026-01-01T00:00:00Z",
  ...extra,
});

const version = (consentType: string, policyVersion: number, content: string) => ({
  id: `v-${consentType}`,
  consentType,
  policyVersion,
  mandatory: true,
  effectiveDate: "2026-03-04T00:00:00Z",
  content,
  publisherId: "p1",
  publisherName: "Meera",
});

const renderPage = () => renderWithDataRouter([{ path: "/", element: <LegalDocumentsScreen /> }]);

beforeEach(() => {
  state.role = "ADMIN";
  state.perms = new Set(["LEGAL_DOCUMENTS:CREATE", "LEGAL_DOCUMENTS:UPDATE"]);
  state.typesError = false;
  state.types = [type("TERMS", "Terms of Service"), type("PHOTO", "Photo Release", { systemDefined: false, mandatory: false })];
  state.versions = [version("TERMS", 3, "# Terms\nBe kind.")];
  state.includeInactive = [];
  state.publish.mockReset().mockResolvedValue({});
  state.create.mockReset().mockResolvedValue({ key: "NEW" });
  state.toggleMandatory.mockReset();
  state.toggleActive.mockReset();
});

describe("LegalDocumentsScreen", () => {
  it("lists every consent form and opens the first one's published text", async () => {
    renderPage();
    const list = await screen.findByRole("list", { name: "Consent forms" });
    expect(within(list).getByRole("button", { name: /Terms of Service/ })).toHaveAttribute("aria-current", "true");
    expect(within(list).getByText("Version 3")).toBeInTheDocument();
    expect(within(list).getByText("Not published · Optional")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByText(/Published version 3 .* by Meera/)).toBeInTheDocument();
    expect(screen.getByLabelText("Terms of Service, version 3")).toHaveTextContent("Be kind.");
  });

  it("switches to another form and shows that it has nothing published", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Photo Release/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Photo Release" })).toBeInTheDocument();
    expect(screen.getByText("Nothing published yet")).toBeInTheDocument();
  });

  it("hides the registration switch on original documents from non super admins", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 2, name: "Terms of Service" });
    expect(screen.queryByRole("switch", { name: "Required at registration" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Photo Release/ }));
    await userEvent.click(screen.getByRole("switch", { name: "Required at registration" }));
    expect(state.toggleMandatory).toHaveBeenCalledWith({ id: "id-PHOTO", value: true });
  });

  it("lets a super admin change the original documents", async () => {
    state.role = "SUPADM";
    renderPage();
    expect(await screen.findByRole("switch", { name: "Required at registration" })).toBeChecked();
    expect(screen.getByText(/gates account registration/)).toBeInTheDocument();
  });

  it("asks before deactivating a form", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Photo Release/ }));
    await userEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm Deactivate" }));
    expect(state.toggleActive).toHaveBeenCalledWith({ id: "id-PHOTO", value: false }, expect.any(Object));
  });

  it("offers to reactivate an inactive form", async () => {
    state.types = [type("OLD", "Old Waiver", { active: false, systemDefined: false })];
    state.versions = [];
    renderPage();
    expect(await screen.findByText("This consent form is deactivated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publish new version/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reactivate" }));
    expect(state.toggleActive).toHaveBeenCalledWith({ id: "id-OLD", value: true });
  });

  it("asks the server for inactive forms when the switch is on", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("switch", { name: "Show inactive" }));
    expect(state.includeInactive.at(-1)).toBe(true);
  });

  it("publishes pasted text", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Publish new version/ }));
    const sheet = await screen.findByRole("dialog", { name: "Publish new version" });
    await userEvent.type(within(sheet).getByLabelText("Document content (Markdown)"), "New terms");
    await userEvent.click(within(sheet).getByRole("button", { name: "Publish version" }));
    expect(state.publish).toHaveBeenCalledWith({ consentType: "TERMS", content: "New terms", file: undefined });
    expect(screen.queryByRole("dialog", { name: "Publish new version" })).not.toBeInTheDocument();
  });

  it("will not publish an empty version", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Publish new version/ }));
    const sheet = await screen.findByRole("dialog", { name: "Publish new version" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Publish version" }));
    expect(within(sheet).getByText("Paste the document text first.")).toBeInTheDocument();
    expect(state.publish).not.toHaveBeenCalled();
  });

  it("publishes an uploaded file", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Publish new version/ }));
    const sheet = await screen.findByRole("dialog", { name: "Publish new version" });
    await userEvent.click(within(sheet).getByRole("radio", { name: "Upload file" }));
    const file = new File(["# hi"], "terms.md", { type: "text/markdown" });
    await userEvent.upload(within(sheet).getByLabelText(/Upload a Markdown or text file/), file);
    await userEvent.click(within(sheet).getByRole("button", { name: "Publish version" }));
    expect(state.publish).toHaveBeenCalledWith({ consentType: "TERMS", content: undefined, file });
  });

  it("adds a consent form and opens it", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Add consent form" }));
    const sheet = await screen.findByRole("dialog", { name: "Add consent form" });
    const submit = within(sheet).getByRole("button", { name: "Add consent form" });
    expect(submit).toBeDisabled();
    await userEvent.type(within(sheet).getByLabelText("Form name"), "Photo Release Consent");
    await userEvent.click(submit);
    expect(state.create).toHaveBeenCalledWith({ label: "Photo Release Consent" });
  });

  it("hides publishing and adding without the permission", async () => {
    state.perms = new Set();
    renderPage();
    await screen.findByRole("heading", { level: 2, name: "Terms of Service" });
    expect(screen.queryByRole("button", { name: /Publish new version/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add consent form" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
  });

  it("says when the documents failed to load", async () => {
    state.typesError = true;
    renderPage();
    expect(await screen.findByText("Failed to load active versions.")).toBeInTheDocument();
  });
});
