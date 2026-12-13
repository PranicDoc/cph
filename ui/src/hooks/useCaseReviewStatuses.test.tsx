import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/axios", () => ({ default: { get } }));
vi.mock("./useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));

import type { CaseReviewStatusResponse } from "../types/review";
import { useCaseReviewStatuses } from "./useCaseReviewStatuses";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useCaseReviewStatuses", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the status sent with the list without asking again", async () => {
    const seed: Record<string, CaseReviewStatusResponse> = { c1: { caseId: "c1", status: "NOT_SUBMITTED", eligible: true, latestRevisionNo: null } };
    const { result } = renderHook(() => useCaseReviewStatuses(["c1"], { seed }), { wrapper });
    expect(result.current.data).toEqual(seed);
    await new Promise((r) => setTimeout(r, 20));
    expect(get).not.toHaveBeenCalled();
  });

  it("asks the server when nothing was sent with the list", async () => {
    get.mockResolvedValue({ data: [{ caseId: "c1", status: "NOT_SUBMITTED", eligible: true, latestRevisionNo: null }] });
    const { result } = renderHook(() => useCaseReviewStatuses(["c1"]), { wrapper });
    await waitFor(() => expect(result.current.data?.c1.eligible).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
  });
});
