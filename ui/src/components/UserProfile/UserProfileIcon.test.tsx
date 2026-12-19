import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const { mockUseAuth, mockUseUiVersion, mockUseMyPermissions, mockUseAdminAccess } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseUiVersion: vi.fn(),
  mockUseMyPermissions: vi.fn(),
  mockUseAdminAccess: vi.fn(),
}));

vi.mock("../../context/AuthContext", () => ({ useAuth: () => mockUseAuth() }));
vi.mock("../../ui-version", () => ({ useUiVersion: () => mockUseUiVersion() }));
vi.mock("../PlanPicker", () => ({ PlanPicker: () => <div>plan picker</div> }));
vi.mock("../../hooks/useMyPermissions", () => ({ useMyPermissions: () => mockUseMyPermissions() }));
vi.mock("../../hooks/useAdminAccess", () => ({ useAdminAccess: () => mockUseAdminAccess() }));

import { UserProfileIcon } from "./UserProfileIcon";

// The first Radix menu render is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 20000 });

const setTheme = vi.fn();

function view(overrides: Record<string, unknown> = {}) {
  mockUseUiVersion.mockReturnValue({
    uiVersion: "classic",
    isNewView: false,
    theme: "dark",
    resolvedTheme: "dark",
    setTheme,
    ...overrides,
  });
}

async function openMenu(path = "/") {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <UserProfileIcon />
    </MemoryRouter>
  );
  await user.click(screen.getByRole("button"));
  return user;
}

describe("UserProfileIcon, view items", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: "1", fullName: "Asha Rao", email: "asha@example.com" },
      logout: vi.fn(),
    });
    mockUseMyPermissions.mockReturnValue({ data: { grants: {} } });
    mockUseAdminAccess.mockReturnValue({ adminAccess: false, isLoading: false, isError: false });
  });

  it("offers no way to switch views", async () => {
    view({ uiVersion: "new", isNewView: true });
    await openMenu();
    await screen.findByRole("menuitem", { name: /upgrade plan/i });
    expect(screen.queryByRole("menuitem", { name: /classic view|new view/i })).not.toBeInTheDocument();
  });

  it("hides theme and feedback items when the kill switch brings back classic", async () => {
    view();
    await openMenu();
    await screen.findByRole("menuitem", { name: /upgrade plan/i });
    expect(screen.queryByText(/share feedback/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Dark" })).not.toBeInTheDocument();
  });

  it("lists the languages in their own script in every view", async () => {
    view();
    await openMenu();
    expect(await screen.findByRole("menuitemradio", { name: "English" })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: "தமிழ்" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "हिन्दी" })).toBeInTheDocument();
  });

  it("links feedback to the HealingARK mailbox in the new view", async () => {
    view({ uiVersion: "new", isNewView: true });
    await openMenu();
    const link = await screen.findByRole("menuitem", { name: /share feedback/i });
    expect(link).toHaveAttribute("href", expect.stringContaining("mailto:hello@healingark.in"));
  });

  it("lets the user pick Dark, Light or System in the new view", async () => {
    view({ uiVersion: "new", isNewView: true, theme: "dark" });
    const user = await openMenu();
    expect(await screen.findByRole("menuitemradio", { name: "Dark" })).toBeChecked();
    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(setTheme).toHaveBeenCalledWith("light");
  });
});

describe("UserProfileIcon, admin entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: "1", fullName: "Asha Rao", email: "asha@example.com", role: "HEALER" },
      logout: vi.fn(),
    });
    view();
  });

  it("links the super admin (adminAccess from /auth/me) to the first admin screen", async () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: true, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: { CREDIT_ACCOUNTS: ["ADMIN"] }, superAdmin: true } });
    await openMenu();
    const admin = await screen.findByRole("menuitem", { name: /admin/i });
    expect(admin).toHaveAttribute("href", "/admin/accounts");
  });

  it("has no admin entry for a healer, even one whose roles grant admin resources", async () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: false, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: { MASTER_DATA_PROTOCOLS: ["READ"], PACKAGES: ["READ"], ROLES: ["READ"] } } });
    await openMenu();
    await screen.findByRole("menuitem", { name: /logout/i });
    expect(screen.queryByRole("menuitem", { name: /admin/i })).toBeNull();
  });

  it("hides the admin entry inside the admin area", async () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: true, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: { CREDIT_ACCOUNTS: ["READ"], GLOBAL_CONFIG: ["READ"], PACKAGES: ["READ"], MASTER_DATA_COLORS: ["READ"], HEALER_REG: ["READ"], LEGAL_DOCUMENTS: ["READ"], ROLES: ["READ"] } } });
    await openMenu("/admin/accounts");
    await screen.findByRole("menuitem", { name: /logout/i });
    expect(screen.queryByRole("menuitem", { name: /^admin$/i })).toBeNull();
  });
});
