import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../../lib/axios";
import { extractDetail } from "../../lib/utils";

export interface AdminTopupPack {
  id: string;
  credits: number;
  list_price_paise: number;
  offer_price_paise: number | null;
  offer_tag: string | null;
  display_order: number;
  active: boolean;
}

/** A pack as typed in the form, prices in rupees. */
export interface TopupPackDraft {
  credits: string;
  list: string;
  offer: string;
  tag: string;
  order: string;
  active: boolean;
}

const QK = ["admin-topup-packs"] as const;
const BASE = "/api/admin/credit/topup-packs";

export function topupDraftFrom(initial?: AdminTopupPack): TopupPackDraft {
  return {
    credits: String(initial?.credits ?? ""),
    list: initial ? String(initial.list_price_paise / 100) : "",
    offer: initial?.offer_price_paise ? String(initial.offer_price_paise / 100) : "",
    tag: initial?.offer_tag ?? "",
    order: String(initial?.display_order ?? 0),
    active: initial?.active ?? true,
  };
}

/** Super-admin top-up packs, sold to healers with an active paid plan. */
export function useTopupPacks() {
  return useQuery<AdminTopupPack[]>({
    queryKey: QK,
    queryFn: () => api.get(BASE).then((r) => r.data),
  });
}

/** Saves one pack. One key per open form: retrying a lost create can't make a second pack. */
export function useSaveTopupPack(initial: AdminTopupPack | undefined, onDone: () => void) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (d: TopupPackDraft) => {
      const body = {
        credits: parseInt(d.credits, 10) || 0,
        list_price_paise: Math.round((parseFloat(d.list) || 0) * 100),
        offer_price_paise: d.offer.trim() === "" ? null : Math.round((parseFloat(d.offer) || 0) * 100),
        offer_tag: d.tag.trim() || null,
        display_order: parseInt(d.order, 10) || 0,
        active: d.active,
      };
      return initial ? api.put(`${BASE}/${initial.id}`, body) : api.post(BASE, body, { headers: { "X-Idempotency-Key": key.current } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Saved");
      onDone();
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to save", { duration: 5000 }),
  });
}

export function useDeleteTopupPack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to delete", { duration: 5000 }),
  });
}
