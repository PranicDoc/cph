import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import MasterDataScreen from "./MasterDataScreen";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const perms = vi.hoisted(() => ({ all: true, role: "SUPADM" }));
vi.mock("@/hooks/useMyPermissions", () => ({
  useCan: () => () => perms.all,
  // No active unlock of shared entries (useElevation reads this).
  useMyPermissions: () => ({ data: { elevations: {} } }),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: perms.role } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import api from "@/lib/axios";

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;
const mPut = api.put as unknown as ReturnType<typeof vi.fn>;
const mDelete = api.delete as unknown as ReturnType<typeof vi.fn>;

const color = (id: string, name: string, category: string | null, healerId: string | null = null) => ({
  id, code: id.toUpperCase(), name, colorHex: "#ffffff", properties: ["Calming"], category, healerId,
});
const COLORS = [
  color("green", "Green", "CLEANSING"),
  color("red", "Red", "ENERGISING"),
  // Used both ways: one row per category.
  color("violet_e", "Violet", "ENERGISING"),
  color("violet_c", "Violet", "CLEANSING"),
];
const CHAKRAS = [
  { id: "k1", code: "CROWN", name: "Crown", category: "major", location: "Top of the head", healerId: null },
  { id: "k2", code: "MINE", name: "My chakra", category: "minor", location: "", healerId: "me" },
];
const PROTOCOLS = [
  { id: "p1", name: "Headache", sourceBook: "Miracles", pageNumber: 12, category: "Head", protocolType: "PROTOCOL", healerId: null },
  { id: "p2", name: "Sweeping", sourceBook: "Basics", pageNumber: 40, category: "", protocolType: "SUPPLEMENTARY", healerId: "me" },
];
const GROUPS = [{ protocolChakraId: "pc1", chakraId: "k1", chakraName: "Crown", healerId: null, cleansingColorIds: ["green"], energisingColorIds: ["violet_e"] }];
const JOBS = [
  { id: "j1", originalFilename: "protocols.xlsx", status: "COMPLETED", totalRows: 10, created: 2, updated: 7, skipped: 1, errors: ["Row 4: unknown chakra"], failureMessage: null, startedAt: null, completedAt: null, createdAt: "2026-05-01T10:00:00Z" },
  { id: "j2", originalFilename: "bad.csv", status: "FAILED", totalRows: null, created: null, updated: null, skipped: null, errors: [], failureMessage: "The file has no header row", startedAt: null, completedAt: null, createdAt: "2026-05-02T10:00:00Z" },
];

function stub() {
  mGet.mockImplementation((url: string) => {
    const wrap = (data: unknown) => Promise.resolve({ data: { data } });
    if (url.endsWith("/colors")) return wrap(COLORS);
    if (url.endsWith("/chakras")) return wrap(CHAKRAS);
    if (url.endsWith("/protocols/page")) return wrap({ content: PROTOCOLS, totalElements: 2, totalPages: 1, number: 0, size: 50, last: true });
    if (url.endsWith("/import-jobs")) return wrap(JOBS);
    if (url.endsWith("/chakra-colors")) return wrap(GROUPS);
    return wrap([]);
  });
}

const renderPage = () => renderWithDataRouter([{ path: "/", element: <MasterDataScreen /> }]);
const categoryFilter = () => screen.getByRole("radiogroup", { name: "Color category" });
const openTab = async (name: string) => userEvent.click(within(await screen.findByRole("radiogroup", { name: "Master data" })).getByRole("radio", { name }));

// user.type is slow when the full suite runs in parallel; the default 5s is not enough there.
const TYPING_TIMEOUT = 15_000;

beforeEach(() => {
  vi.clearAllMocks();
  perms.all = true;
  perms.role = "SUPADM";
  stub();
  mPost.mockResolvedValue({ data: { data: { id: "new" } } });
  mPut.mockResolvedValue({ data: { data: {} } });
  mDelete.mockResolvedValue({ data: {} });
});

describe("MasterDataScreen prana colors", () => {
  it("lists only the selected category's colors", async () => {
    const user = userEvent.setup();
    renderPage();
    const table = () => screen.getByRole("table", { name: /colors$/ });
    await waitFor(() => expect(within(table()).getByText("RED")).toBeInTheDocument());
    expect(within(table()).getByText("VIOLET_E")).toBeInTheDocument();
    expect(within(table()).queryByText("VIOLET_C")).not.toBeInTheDocument();
    expect(within(table()).queryByText("GREEN")).not.toBeInTheDocument();

    await user.click(within(categoryFilter()).getByRole("radio", { name: "Cleansing" }));

    expect(within(table()).getByText("GREEN")).toBeInTheDocument();
    expect(within(table()).getByText("VIOLET_C")).toBeInTheDocument();
    expect(within(table()).queryByText("RED")).not.toBeInTheDocument();
  });

  it("a color added from a tab is saved in that tab's category", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(within(await screen.findByRole("radiogroup", { name: "Color category" })).getByRole("radio", { name: "Cleansing" }));
    await user.click(screen.getByRole("button", { name: "Add Color" }));

    const dialog = await screen.findByRole("dialog", { name: "Add Prana Color" });
    expect(within(dialog).getByRole("radio", { name: "Cleansing" })).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByRole("radio", { name: "Energising" })).toHaveAttribute("aria-checked", "false");

    await user.type(within(dialog).getByLabelText("Name"), "Orange");
    await user.type(within(dialog).getByLabelText("Code"), "orange_c");
    await user.click(within(dialog).getByRole("button", { name: "Add Color" }));

    await waitFor(() =>
      expect(mPost).toHaveBeenCalledWith("/api/v1/masterdata/colors", expect.objectContaining({ code: "ORANGE_C", category: "CLEANSING", properties: [] }))
    );
  }, TYPING_TIMEOUT);

  it("shows the server's message when the name already exists in that category", async () => {
    mPost.mockRejectedValue({ response: { data: { detail: '"Green" already exists in cleansing colors' } } });
    const user = userEvent.setup();
    renderPage();
    await user.click(within(await screen.findByRole("radiogroup", { name: "Color category" })).getByRole("radio", { name: "Cleansing" }));
    await user.click(screen.getByRole("button", { name: "Add Color" }));
    const dialog = await screen.findByRole("dialog", { name: "Add Prana Color" });
    await user.type(within(dialog).getByLabelText("Name"), "Green");
    await user.type(within(dialog).getByLabelText("Code"), "GREEN_2");
    await user.click(within(dialog).getByRole("button", { name: "Add Color" }));

    expect(await within(dialog).findByText('"Green" already exists in cleansing colors')).toBeInTheDocument();
  }, TYPING_TIMEOUT);

  it("asks before deleting a color", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete Red" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mDelete).toHaveBeenCalledWith("/api/v1/masterdata/colors/red"));
  });
});

describe("MasterDataScreen chakras", () => {
  it("lists chakras and edits one without changing its code", async () => {
    const user = userEvent.setup();
    renderPage();
    await openTab("Chakras");
    expect(await screen.findByText("Top of the head")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit Crown" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Chakra" });
    expect(within(dialog).getByLabelText("Code")).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: "Minor" }));
    await user.click(within(dialog).getByRole("button", { name: "Save Changes" }));
    await waitFor(() =>
      expect(mPut).toHaveBeenCalledWith("/api/v1/masterdata/chakras/k1", expect.objectContaining({ code: "CROWN", category: "minor" }))
    );
  });
});

describe("MasterDataScreen protocols", () => {
  it("lists protocols and searches on the server", async () => {
    const user = userEvent.setup();
    renderPage();
    await openTab("Protocols");
    expect(await screen.findByText("Headache")).toBeInTheDocument();
    expect(screen.getByText("Supplementary")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search protocols" }), "head");
    await waitFor(() =>
      expect(mGet).toHaveBeenCalledWith("/api/v1/masterdata/protocols/page", { params: { q: "head", page: 0, size: 50 } })
    );
  }, TYPING_TIMEOUT);

  it("needs a book and page before saving a protocol", async () => {
    const user = userEvent.setup();
    renderPage();
    await openTab("Protocols");
    await user.click(await screen.findByRole("button", { name: "Add Protocol" }));
    const dialog = await screen.findByRole("dialog", { name: "Add Protocol" });
    await user.type(within(dialog).getByLabelText("Protocol/Technique Name"), "New one");
    await user.click(within(dialog).getByRole("button", { name: "Add Protocol" }));
    expect(within(dialog).getByText("Book and Page number are required.")).toBeInTheDocument();
    expect(mPost).not.toHaveBeenCalled();
  }, TYPING_TIMEOUT);

  it("keeps a new protocol open so its chakras can be added", async () => {
    mPost.mockResolvedValue({ data: { data: { ...PROTOCOLS[1], id: "p9", name: "New one" } } });
    const user = userEvent.setup();
    renderPage();
    await openTab("Protocols");
    await user.click(await screen.findByRole("button", { name: "Add Protocol" }));
    const dialog = await screen.findByRole("dialog", { name: "Add Protocol" });
    await user.type(within(dialog).getByLabelText(/^Book/), "Basics");
    await user.type(within(dialog).getByLabelText(/^Page/), "7");
    await user.click(within(dialog).getByRole("radio", { name: "Supplementary" }));
    await user.click(within(dialog).getByRole("button", { name: "Add Protocol" }));
    await waitFor(() =>
      expect(mPost).toHaveBeenCalledWith("/api/v1/masterdata/protocols", expect.objectContaining({ sourceBook: "Basics", pageNumber: 7, protocolType: "SUPPLEMENTARY" }))
    );
    const edit = await screen.findByRole("dialog", { name: "Edit Protocol" });
    expect(within(edit).getByText(/Protocol created/)).toBeInTheDocument();
    expect(within(edit).getByRole("heading", { name: "Chakras & Colors" })).toBeInTheDocument();
  }, TYPING_TIMEOUT);

  it("shows a protocol's chakras and the colors for each", async () => {
    const user = userEvent.setup();
    renderPage();
    await openTab("Protocols");
    await user.click(await screen.findByRole("button", { name: "Edit Headache" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Protocol" });
    expect(await within(dialog).findByText("Crown")).toBeInTheDocument();
    expect(within(dialog).getByText("Green")).toBeInTheDocument();
    expect(within(dialog).getByText("Violet")).toBeInTheDocument();
  });
});

describe("MasterDataScreen imports and access", () => {
  it("lists import jobs with their results and row errors", async () => {
    const user = userEvent.setup();
    renderPage();
    await openTab("Imports");
    expect(await screen.findByText("protocols.xlsx")).toBeInTheDocument();
    expect(screen.getByText("10 rows: 2 created, 7 updated, 1 skipped")).toBeInTheDocument();
    expect(screen.getByText("The file has no header row")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /1 row error/ }));
    expect(await screen.findByText("Row 4: unknown chakra")).toBeInTheDocument();
  });

  it("asks before wiping master data, and only the super admin sees it", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete master data" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete ALL master data?");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mDelete).toHaveBeenCalledWith("/api/v1/masterdata/wipe", { params: { type: "ALL" } }));
  });

  it("hides the wipe and every action from an admin without rights", async () => {
    perms.all = false;
    perms.role = "ADMIN";
    renderPage();
    expect(await screen.findByText("Nothing to show")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete master data" })).not.toBeInTheDocument();
  });
});
