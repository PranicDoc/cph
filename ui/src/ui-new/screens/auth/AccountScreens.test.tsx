import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import api from "@/lib/axios";
import ForgotPasswordScreen from "./ForgotPasswordScreen";
import ResetPasswordScreen from "./ResetPasswordScreen";
import SignUpScreen from "./SignUpScreen";
import AcceptInviteScreen from "./AcceptInviteScreen";

vi.mock("@/lib/axios", () => ({ default: { post: vi.fn() } }));
const login = vi.fn();
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ login }) }));

const post = vi.mocked(api.post);

function at(path: string, node: React.ReactNode) {
  return render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
}

beforeEach(() => {
  post.mockReset();
  login.mockReset();
});

describe("revamped account screens", () => {
  it("sends a reset link and confirms without saying whether the account exists", async () => {
    post.mockResolvedValue({ data: {} });
    at("/forgot-password", <ForgotPasswordScreen />);
    await userEvent.type(screen.getByLabelText(/Email address/), "asha@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(post).toHaveBeenCalledWith("/api/v1/auth/forgot-password", { email: "asha@example.com" });
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
  });

  it("checks the email before sending", async () => {
    at("/forgot-password", <ForgotPasswordScreen />);
    await userEvent.type(screen.getByLabelText(/Email address/), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the expired state when the reset link has no token", () => {
    at("/reset-password", <ResetPasswordScreen />);
    expect(screen.getByRole("heading", { name: "Reset link expired" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forgot-password");
  });

  it("refuses passwords that don't match", async () => {
    at("/reset-password?token=t1", <ResetPasswordScreen />);
    await userEvent.type(screen.getByLabelText(/^New password/), "longenough1");
    await userEvent.type(screen.getByLabelText(/Confirm new password/), "different12");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("resets the password with the link's token", async () => {
    post.mockResolvedValue({ data: {} });
    at("/reset-password?token=t1", <ResetPasswordScreen />);
    await userEvent.type(screen.getByLabelText(/^New password/), "longenough1");
    await userEvent.type(screen.getByLabelText(/Confirm new password/), "longenough1");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(post).toHaveBeenCalledWith("/api/v1/auth/reset-password", { token: "t1", newPassword: "longenough1", confirmPassword: "longenough1" });
    expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
  });

  it("starts sign-up with an email", async () => {
    post.mockResolvedValue({ data: {} });
    at("/signup", <SignUpScreen />);
    await userEvent.type(screen.getByLabelText(/Email address/), "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send verification link" }));
    expect(post).toHaveBeenCalledWith("/api/v1/auth/signup", { email: "new@example.com" });
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
  });

  it("activates an invite and signs in", async () => {
    post.mockResolvedValue({ data: { token: "x" } });
    at("/accept-invite?token=inv", <AcceptInviteScreen />);
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    await userEvent.type(screen.getByLabelText(/^Password/), "secret12");
    await userEvent.click(screen.getByRole("button", { name: "Activate account" }));
    expect(post).toHaveBeenCalledWith("/api/v1/auth/accept-invite", { fullName: "Asha Rao", password: "secret12", phone: "" }, { params: { token: "inv" } });
    expect(login).toHaveBeenCalledWith({ token: "x" });
  });

  it("shows the expired invite state when the server rejects the token", async () => {
    post.mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
    at("/accept-invite?token=inv", <AcceptInviteScreen />);
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    await userEvent.type(screen.getByLabelText(/^Password/), "secret12");
    await userEvent.click(screen.getByRole("button", { name: "Activate account" }));
    expect(await screen.findByRole("heading", { name: "This invite link no longer works" })).toBeInTheDocument();
  });
});
