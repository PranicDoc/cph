import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SignInScreen from "./SignInScreen";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { post: vi.fn() } }));
const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});
const login = vi.fn();
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ login, isAuthenticated: false }) }));

const renderScreen = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SignInScreen />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("SignInScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("says what is missing instead of sending an empty form", async () => {
    const user = userEvent.setup();
    renderScreen();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("signs in, remembers the email when asked, and goes home", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { token: "t" } });
    const user = userEvent.setup();
    renderScreen();
    await user.type(screen.getByLabelText(/Email address/), "asha@example.com");
    await user.type(screen.getByLabelText(/^Password/), "secret");
    await user.click(screen.getByRole("checkbox", { name: "Remember my email on this device" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.post).toHaveBeenCalledWith("/api/v1/auth/login", { email: "asha@example.com", password: "secret" });
    expect(login).toHaveBeenCalledWith({ token: "t" });
    expect(localStorage.getItem("rememberedEmail")).toBe("asha@example.com");
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });

  it("shows the server's reason when sign-in fails", async () => {
    vi.mocked(api.post).mockRejectedValue({ response: { data: { detail: "Wrong email or password" } } });
    const user = userEvent.setup();
    renderScreen();
    await user.type(screen.getByLabelText(/Email address/), "asha@example.com");
    await user.type(screen.getByLabelText(/^Password/), "nope");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Wrong email or password|try again/i);
    expect(login).not.toHaveBeenCalled();
  });
});
