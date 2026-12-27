import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../lib/axios";
import type { CaseImportDetail, CaseImportSummary } from "../lib/caseImport";
import { useCan } from "./useMyPermissions";

const LIST_KEY = ["case-imports"] as const;
const URL = "/api/v1/case-imports";
const POLL_MS = 4000;

const isReading = (row: { status: string }) => row.status === "QUEUED" || row.status === "READING";

/** Whether this healer may import old cases from a PDF: a role of theirs grants Cases: Import. */
export function useCanImportCases(): boolean {
  return useCan()("CASE", "IMPORT");
}

/** The healer's unfinished imports. Asks again every few seconds while one is being read. */
export function useCaseImports() {
  return useQuery<CaseImportSummary[]>({
    queryKey: LIST_KEY,
    queryFn: () => api.get(URL).then((r) => r.data),
    refetchInterval: (query) => (query.state.data?.some(isReading) ? POLL_MS : false),
  });
}

export function useCaseImport(id: string | undefined) {
  return useQuery<CaseImportDetail>({
    queryKey: [...LIST_KEY, id],
    queryFn: () => api.get(`${URL}/${id}`).then((r) => r.data),
    enabled: !!id,
    // The links to the page pictures run out, so an old answer is not kept for the next visit.
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data && isReading(query.state.data) ? POLL_MS : false),
  });
}

export function useUploadCaseImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api
        .post<CaseImportSummary>(URL, body, {
          // Without this the client's JSON default turns the form into JSON and the PDF is lost.
          headers: { "Content-Type": undefined },
        })
        .then((r) => r.data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: LIST_KEY, exact: true }),
  });
}

export function useRemoveCaseImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${URL}/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: LIST_KEY, exact: true }),
  });
}

/** Keeps what the healer corrected or confirmed. */
export function useCorrectCaseImport(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Record<string, string>) =>
      api.put<CaseImportDetail>(`${URL}/${id}/values`, { values }).then((r) => r.data),
    onSuccess: (detail) => {
      qc.setQueryData([...LIST_KEY, id], detail);
      return qc.invalidateQueries({ queryKey: LIST_KEY, exact: true });
    },
  });
}

/** Makes the patient, the case and its sessions. */
export function useConfirmCaseImport(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (choice: { patientId: string | null; newPatient: boolean }) =>
      api.post<{ patientId: string; caseId: string }>(`${URL}/${id}/confirm`, choice).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ predicate: (query) => query.queryKey[1] !== id }),
  });
}
