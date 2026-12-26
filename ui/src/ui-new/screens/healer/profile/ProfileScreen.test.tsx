import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ProfilePageState } from "@/ui-new/pages/NewProfile";
import ProfileScreen from "./ProfileScreen";

vi.mock("@/hooks/useCreditAccount", () => ({
  useCreditAccount: () => ({ data: { free_balance: 10, paid_balance: 5, plan_tier: "pro", plan_expires_at: null }, isLoading: false }),
}));
vi.mock("@/ui-version", () => ({ useUiVersion: () => ({ isNewView: true }) }));
vi.mock("@/hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("@/components/AutoRenewCard", () => ({ AutoRenewCard: () => null }));
vi.mock("@/ui-new/components/CreditHistoryCard", () => ({ CreditHistoryCard: () => null }));
vi.mock("@/ui-new/components/Certification", () => ({ CertificationCard: () => null }));
vi.mock("@/components/DeleteMyAccount", () => ({ DeleteMyAccount: () => null }));

function state(over: Partial<ProfilePageState> = {}): ProfilePageState {
  return {
    isLoading: false,
    displayName: "Asha Rao",
    displayEmail: "asha@example.com",
    displayPhone: "",
    displayLevel: "Advanced",
    hasPassword: true,
    hasGoogleLinked: false,
    emailChanged: false,
    editing: false,
    draft: { fullName: "Asha Rao", email: "asha@example.com", phone: "", currentPassword: "" },
    setDraft: vi.fn(),
    enterEdit: vi.fn(),
    cancelEdit: vi.fn(),
    saveEdit: vi.fn(),
    nameCostLine: "Your next name change is free.",
    savingProfile: false,
    pwEditing: false,
    setPwEditing: vi.fn(),
    pwDraft: { current: "", newPwd: "", confirm: "" },
    setPwDraft: vi.fn(),
    savePw: vi.fn(),
    cancelPwEdit: vi.fn(),
    savingPw: false,
    linkGoogle: vi.fn(),
    linkingGoogle: false,
    askUnlinkGoogle: vi.fn(),
    autoSubmitForReview: false,
    setAutoSubmitForReview: vi.fn(),
    savingReviewPref: false,
    noInstructorLinked: false,
    openUpgrade: vi.fn(),
    ...over,
  };
}

function renderScreen(page: ProfilePageState) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ProfileScreen page={page} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProfileScreen (revamp)", () => {
  it("shows details, credits and the switch back to the current look", () => {
    renderScreen(state());
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Asha Rao/ })).toBeInTheDocument();
    expect(screen.getByText("asha@example.com")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Try the new look" })).toBeInTheDocument();
  });

  it("starts editing and saves through the page state", async () => {
    const page = state({ editing: true });
    renderScreen(page);
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(page.saveEdit).toHaveBeenCalled();
  });

  it("asks for the current password when the email changes", () => {
    renderScreen(state({ editing: true, emailChanged: true }));
    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
  });

  it("keeps Google unlink off until a password is set", () => {
    renderScreen(state({ hasGoogleLinked: true, hasPassword: false }));
    expect(screen.getByRole("button", { name: "Unlink Google account" })).toBeDisabled();
  });

  it("opens the upgrade dialog", async () => {
    const page = state();
    renderScreen(page);
    await userEvent.click(screen.getByRole("button", { name: "Upgrade plan" }));
    expect(page.openUpgrade).toHaveBeenCalled();
  });
});
