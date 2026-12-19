import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { mockUseAuth, mockUseMyPermissions, mockUseAdminAccess } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseMyPermissions: vi.fn(),
  mockUseAdminAccess: vi.fn(),
}));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => mockUseAuth() }));
vi.mock("../../hooks/useMyPermissions", () => ({ useMyPermissions: () => mockUseMyPermissions() }));
vi.mock("../../hooks/useAdminAccess", () => ({ useAdminAccess: () => mockUseAdminAccess() }));

import AdminRoute from "./AdminRoute";

function at(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<p>healer home</p>} />
        <Route path="/forbidden" element={<p>forbidden</p>} />
        <Route path="/login" element={<p>login</p>} />
        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<p>admin index</p>} />
          <Route path="/admin/accounts" element={<p>accounts</p>} />
          <Route path="/admin/packages" element={<p>packages</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const everyAdminGrant = { CREDIT_ACCOUNTS: ["READ", "CREATE", "ADMIN"], GLOBAL_CONFIG: ["READ"], PACKAGES: ["READ"], HEALER_REG: ["READ"], LEGAL_DOCUMENTS: ["READ"], ROLES: ["READ"] };

describe("AdminRoute, super admin only", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, user: { id: "1", role: "HEALER" } });
    mockUseAdminAccess.mockReturnValue({ adminAccess: false, isLoading: false, isError: false });
  });

  it("sends a healer home, even one whose roles grant admin resources", () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: false, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: everyAdminGrant }, isLoading: false, isError: false });
    at("/admin/packages");
    expect(screen.getByText("healer home")).toBeInTheDocument();
  });

  it("sends a healer home from /admin itself", () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: false, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: { MASTER_DATA_PROTOCOLS: ["READ"] } }, isLoading: false, isError: false });
    at("/admin");
    expect(screen.getByText("healer home")).toBeInTheDocument();
  });

  it("lets the super admin in", () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: true, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: everyAdminGrant, superAdmin: true }, isLoading: false, isError: false });
    at("/admin/packages");
    expect(screen.getByText("packages")).toBeInTheDocument();
  });

  it("opens the first screen from /admin for the super admin", () => {
    mockUseAdminAccess.mockReturnValue({ adminAccess: true, isLoading: false, isError: false });
    mockUseMyPermissions.mockReturnValue({ data: { grants: everyAdminGrant, superAdmin: true }, isLoading: false, isError: false });
    at("/admin");
    expect(screen.getByText("accounts")).toBeInTheDocument();
  });

  it("sends a signed-out visitor to login", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, user: null });
    mockUseMyPermissions.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    at("/admin/accounts");
    expect(screen.getByText("login")).toBeInTheDocument();
  });
});
