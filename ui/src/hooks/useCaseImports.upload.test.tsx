import type { ReactNode } from "react";
import { afterEach, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { InternalAxiosRequestConfig } from "axios";
import api from "@/lib/axios";
import { useUploadCaseImport } from "./useCaseImports";

const adapter = api.defaults.adapter;
afterEach(() => {
  api.defaults.adapter = adapter;
});

// The real client, not a mock: its default JSON header would turn the form into JSON and lose the PDF.
it("sends the PDF as a file upload, not as JSON", async () => {
  let sent: InternalAxiosRequestConfig | undefined;
  api.defaults.adapter = async (config) => {
    sent = config;
    return { data: { id: "i1" }, status: 202, statusText: "Accepted", headers: {}, config };
  };
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useUploadCaseImport(), { wrapper });

  await result.current.mutateAsync(new File(["%PDF-"], "old.pdf", { type: "application/pdf" }));

  expect(sent?.data).toBeInstanceOf(FormData);
  expect([...(sent?.data as FormData).keys()]).toEqual(["file"]);
  expect(String(sent?.headers.getContentType() ?? "")).not.toContain("json");
});
