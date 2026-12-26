import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "h1" }, setUser: vi.fn() }) }));
vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));

import api from "@/lib/axios";
import { ReleaseEmailsCard } from "./ReleaseEmailsCard";

beforeEach(() => vi.clearAllMocks());

it("turns the emails off and shows what was saved", async () => {
  vi.mocked(api.get).mockResolvedValueOnce({ data: { releaseEmails: true } }).mockResolvedValue({ data: { releaseEmails: false } });
  vi.mocked(api.put).mockResolvedValue({ data: {} });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReleaseEmailsCard />
    </QueryClientProvider>,
  );

  const toggle = screen.getByRole("switch", { name: /What's new emails/ });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).toBeChecked();
  await userEvent.click(toggle);

  expect(api.put).toHaveBeenCalledWith("/api/v1/auth/me/release-emails", { enabled: false });
  await waitFor(() => expect(toggle).not.toBeChecked());
});
