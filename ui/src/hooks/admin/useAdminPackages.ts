import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { extractDetail } from "../../lib/utils";
import type { ValidityUnit } from "../../lib/validity";

export interface AdminPrice {
  billing_cycle: "MONTHLY" | "YEARLY" | "ONE_TIME";
  list_price_paise: number;
  offer_price_paise: number | null;
  credits: number;
  offer_tag: string | null;
  active: boolean;
}

export interface AdminPackage {
  prices?: AdminPrice[];
  id: string;
  name: string;
  credits: number;
  price_paise: number;
  currency: string;
  active: boolean;
  display_order: number;
  validity_value: number | null;
  validity_unit: ValidityUnit | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePackagePayload {
  prices?: AdminPrice[];
  name: string;
  credits: number;
  price_paise: number;
  currency?: string;
  display_order?: number;
  /** 0 = never expires */
  validity_value?: number;
  validity_unit?: ValidityUnit;
}

export interface UpdatePackagePayload {
  prices?: AdminPrice[];
  name?: string;
  credits?: number;
  price_paise?: number;
  currency?: string;
  active?: boolean;
  display_order?: number;
  validity_value?: number;
  validity_unit?: ValidityUnit;
}

const QK = ["admin-packages"] as const;

export function useAdminPackages() {
  return useQuery<AdminPackage[]>({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/credit/packages").then((r) => r.data),
  });
}

export function useCreatePackage() {
  const qc = useQueryClient();
  // Retrying the same package reuses its key, so a lost response can't create it twice.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (payload: CreatePackagePayload) => {
      const body = JSON.stringify(payload);
      if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      return api
        .post("/api/admin/credit/packages", payload, { headers: { "X-Idempotency-Key": attempt.current.key } })
        .then((r) => r.data);
    },
    onSuccess: () => {
      attempt.current = null;
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Saved");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to save", { duration: 5000 }),
  });
}

export function useUpdatePackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdatePackagePayload }) =>
      api.put(`/api/admin/credit/packages/${id}`, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Saved");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to save", { duration: 5000 }),
  });
}

export function useDeletePackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/api/admin/credit/packages/${id}`).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to delete", { duration: 5000 }),
  });
}
