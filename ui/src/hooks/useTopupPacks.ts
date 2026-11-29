import { useQuery } from "@tanstack/react-query";
import api from "../lib/axios";

export interface TopupPack {
  id: string;
  credits: number;
  list_price_paise: number;
  price_paise: number;
  offer_tag: string | null;
}

export interface TopupOffers {
  /** An active paid plan is needed to buy a pack. */
  eligible: boolean;
  packs: TopupPack[];
}

export function useTopupPacks() {
  return useQuery<TopupOffers>({
    queryKey: ["topup-packs"],
    queryFn: () => api.get("/api/credits/topup-packs").then((r) => JSON.parse(r?.data?.data)),
    staleTime: 60 * 1000,
  });
}
