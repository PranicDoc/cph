import { rupees } from "./plans";

export type CouponCycle = "MONTHLY" | "YEARLY" | "ONE_TIME";

export interface Coupon {
  id: string;
  code: string;
  discount_type: "PERCENT" | "FLAT";
  /** Percent, or paise for a flat discount. */
  discount_value: number;
  max_discount_paise: number | null;
  valid_from: string | null;
  expires_at: string | null;
  /** 0 = the first payment only. */
  duration_months: number;
  active: boolean;
  max_redemptions: number | null;
  per_account_limit: number | null;
  /** Empty = every billing period. */
  billing_cycles: CouponCycle[];
  /** Empty = every plan. */
  package_ids: string[];
  uses: number;
}

export type CouponInput = Omit<Coupon, "id" | "uses">;

/** The form's text fields; money is typed in rupees and days are Indian calendar days. */
export interface CouponDraft {
  code: string;
  type: "PERCENT" | "FLAT";
  value: string;
  cap: string;
  from: string;
  until: string;
  months: string;
  active: boolean;
  maxUses: string;
  perAccount: string;
  cycles: CouponCycle[];
  packageIds: string[];
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The Indian calendar day of a moment, as a date input's value. */
export const istDay = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10) : "";

export function draftFrom(c?: Coupon): CouponDraft {
  return {
    code: c?.code ?? "",
    type: c?.discount_type ?? "PERCENT",
    value: c ? String(c.discount_type === "FLAT" ? c.discount_value / 100 : c.discount_value) : "",
    cap: c?.max_discount_paise ? String(c.max_discount_paise / 100) : "",
    from: istDay(c?.valid_from ?? null),
    until: istDay(c?.expires_at ?? null),
    months: c?.duration_months ? String(c.duration_months) : "",
    active: c?.active ?? true,
    maxUses: c?.max_redemptions ? String(c.max_redemptions) : "",
    // A new coupon starts at one use per healer; clearing the box removes the limit.
    perAccount: c ? String(c.per_account_limit ?? "") : "1",
    cycles: c?.billing_cycles ?? [],
    packageIds: c?.package_ids ?? [],
  };
}

const wholeOrNull = (text: string) => (text.trim() === "" ? null : parseInt(text, 10));
const paise = (text: string) => Math.round((parseFloat(text) || 0) * 100);

/** The coupon starts at the beginning of its first day and ends at the end of its last, Indian time. */
export function toInput(d: CouponDraft): CouponInput {
  return {
    code: d.code.trim().toUpperCase(),
    discount_type: d.type,
    discount_value: d.type === "FLAT" ? paise(d.value) : parseInt(d.value, 10) || 0,
    max_discount_paise: d.type === "PERCENT" && d.cap.trim() !== "" ? paise(d.cap) : null,
    valid_from: d.from ? new Date(`${d.from}T00:00:00+05:30`).toISOString() : null,
    expires_at: d.until ? new Date(`${d.until}T23:59:59+05:30`).toISOString() : null,
    duration_months: wholeOrNull(d.months) ?? 0,
    active: d.active,
    max_redemptions: wholeOrNull(d.maxUses),
    per_account_limit: wholeOrNull(d.perAccount),
    billing_cycles: d.cycles,
    package_ids: d.packageIds,
  };
}

export const discountLabel = (c: Coupon) =>
  c.discount_type === "FLAT"
    ? `${rupees(c.discount_value)} off`
    : `${c.discount_value}% off${c.max_discount_paise ? `, up to ${rupees(c.max_discount_paise)}` : ""}`;

export const durationLabel = (c: Coupon) =>
  c.duration_months ? `${c.duration_months} month${c.duration_months === 1 ? "" : "s"}` : "First payment";

export function couponStatus(c: Coupon, now = Date.now()): "Off" | "Expired" | "Scheduled" | "Active" {
  if (!c.active) return "Off";
  if (c.expires_at && new Date(c.expires_at).getTime() <= now) return "Expired";
  if (c.valid_from && new Date(c.valid_from).getTime() > now) return "Scheduled";
  return "Active";
}
