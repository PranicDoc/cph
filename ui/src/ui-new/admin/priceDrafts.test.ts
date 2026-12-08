import { describe, expect, it } from "vitest";
import { draftsFrom, pricesToSave } from "./priceDrafts";

const drafts = (over: Record<string, unknown>) => {
  const d = draftsFrom();
  d.YEARLY = { offered: true, list: "6000", offer: "5000", credits: "25", tag: " Opening offer ", ...over };
  return d;
};

describe("package price drafts", () => {
  it("saves rupees as paise and leaves out periods that are not sold", () => {
    expect(pricesToSave(drafts({}))).toEqual({
      prices: [{
        billing_cycle: "YEARLY", list_price_paise: 600000, offer_price_paise: 500000, credits: 25,
        offer_tag: "Opening offer", active: true,
      }],
    });
  });

  it("drops the tag when there is no offer", () => {
    expect(pricesToSave(drafts({ offer: "" }))).toMatchObject({ prices: [{ offer_price_paise: null, offer_tag: null }] });
  });

  it("refuses an offer that is not below the actual price, and a package with nothing to sell", () => {
    expect(pricesToSave(drafts({ offer: "6000" }))).toHaveProperty("error");
    expect(pricesToSave(drafts({ offered: false }))).toEqual({ error: "Offer at least one price." });
  });

  it("keeps an offer of 0, with its tag", () => {
    expect(pricesToSave(drafts({ offer: "0" }))).toMatchObject({ prices: [{ offer_price_paise: 0, offer_tag: "Opening offer" }] });
  });

  it("needs an actual price above 0, except on the built-in FREE plan", () => {
    const free = drafts({ list: "0", offer: "" });

    expect(pricesToSave(free, "PRO")).toEqual({ error: "Yearly: the actual price must be above 0." });
    expect(pricesToSave(free, "Free")).toHaveProperty("prices");
  });

  it("round-trips saved prices", () => {
    const loaded = draftsFrom({
      prices: [{ billing_cycle: "MONTHLY", list_price_paise: 49950, offer_price_paise: null, credits: 2, offer_tag: null, active: true }],
    } as never);

    expect(loaded.MONTHLY).toEqual({ offered: true, list: "499.5", offer: "", credits: "2", tag: "" });
    expect(loaded.YEARLY.offered).toBe(false);
  });
});
