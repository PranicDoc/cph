import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useProtocolUnderstanding } from "./useProtocolUnderstanding";
import api from "@/lib/axios";

vi.mock("@/lib/axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const selection = (chakra: string) => ({ chakra, energisingColors: [], cleansingColors: [], reason: "Why" });

describe("useProtocolUnderstanding priority order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mGet.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith("/chakras")
          ? { data: { data: ["Crown", "Basic", "Navel"] } }
          : { data: { chakraSelections: [selection("Basic"), selection("Gone"), selection("Crown")] } }
      )
    );
    mPost.mockResolvedValue({ data: {} });
  });

  it("is the order of the saved selections, with chakras scanned since then last", async () => {
    const { result } = renderHook(() => useProtocolUnderstanding("c1"), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));

    expect(result.current.priority).toEqual(["Basic", "Crown", "Navel"]);
    // The rows keep the scanned list's order.
    expect(result.current.rows.map((r) => r.chakra)).toEqual(["Crown", "Basic", "Navel"]);
  });

  it("is the order every save is sent in, whole or partial, so a plain save keeps it", async () => {
    const { result } = renderHook(() => useProtocolUnderstanding("c1"), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    const sent = (call: number) =>
      (mPost.mock.calls[call][1] as { chakraSelections: { chakra: string }[] }).chakraSelections.map((s) => s.chakra);

    await act(() => result.current.save.mutateAsync(undefined));
    expect(sent(0)).toEqual(["Basic", "Crown", "Navel"]);

    act(() => result.current.setPriority(["Navel", "Basic", "Crown"]));
    await act(() => result.current.save.mutateAsync(result.current.rows.filter((r) => r.chakra !== "Basic")));
    expect(sent(1)).toEqual(["Navel", "Crown"]);
  });
});
