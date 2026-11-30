import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import api from "../../lib/axios";
import { extractDetail } from "../../lib/utils";
import { useCan } from "../../hooks/useMyPermissions";
import { useAdminPackages } from "../../hooks/admin/useAdminPackages";
import {
  couponStatus, discountLabel, draftFrom, durationLabel, istDay, toInput,
  type Coupon, type CouponCycle, type CouponDraft,
} from "../../lib/coupons";
import { HlField, HlSelect, HlSwitch } from "../../ui-new/components/Controls";

const QK = ["admin-coupons"] as const;
const BASE = "/api/admin/credit/coupons";
const CYCLES: { value: CouponCycle; label: string }[] = [
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
  { value: "ONE_TIME", label: "One-time" },
];

function Checks<T extends string>({ legend, help, options, chosen, onChange }: {
  legend: string;
  help: string;
  options: { value: T; label: string }[];
  chosen: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="lbl">{legend}</legend>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {options.map((o) => (
          <label key={o.value} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="checkbox"
              checked={chosen.includes(o.value)}
              onChange={(e) => onChange(e.target.checked ? [...chosen, o.value] : chosen.filter((v) => v !== o.value))}
            />
            {o.label}
          </label>
        ))}
      </div>
      <div className="help">{help}</div>
    </fieldset>
  );
}

function CouponSheet({ initial, onClose }: { initial?: Coupon; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: packages } = useAdminPackages();
  // One key per sheet: retrying a lost create can't make a second coupon.
  const key = useRef(crypto.randomUUID());
  const [d, setD] = useState<CouponDraft>(() => draftFrom(initial));
  const set = <K extends keyof CouponDraft>(field: K, value: CouponDraft[K]) =>
    setD((current) => ({ ...current, [field]: value }));
  const save = useMutation({
    mutationFn: () =>
      initial
        ? api.put(`${BASE}/${initial.id}`, toInput(d))
        : api.post(BASE, toInput(d), { headers: { "X-Idempotency-Key": key.current } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Saved");
      onClose();
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to save", { duration: 5000 }),
  });

  const number = (id: string, field: "value" | "cap" | "months" | "maxUses" | "perAccount", extra: object = {}) => (
    <input id={id} className="input num" type="number" min="0" value={d[field]} onChange={(e) => set(field, e.target.value)} {...extra} />
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="hl-rsheet">
        <form
          className="hlx"
          style={{ display: "flex", flexDirection: "column", gap: 18, padding: 24, height: "100%", overflowY: "auto" }}
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <DialogTitle asChild><h2>{initial ? "Edit coupon" : "New coupon"}</h2></DialogTitle>
          <DialogDescription asChild>
            <p className="muted">The discount comes off the price the plan costs at the time, after any offer. Coupons don't apply to top-ups.</p>
          </DialogDescription>
          <HlField label="Code" htmlFor="cp-code" help="3 to 32 letters, digits or '-'.">
            <input id="cp-code" className="input" required minLength={3} maxLength={32} pattern="[A-Za-z0-9\-]+" style={{ textTransform: "uppercase" }} value={d.code} onChange={(e) => set("code", e.target.value)} />
          </HlField>
          <div className="row2">
            <HlField label="Discount type" htmlFor="cp-type">
              <HlSelect id="cp-type" label="Discount type" value={d.type} onChange={(v) => set("type", v as CouponDraft["type"])} options={[{ value: "PERCENT", label: "Percentage" }, { value: "FLAT", label: "Fixed amount" }]} />
            </HlField>
            <HlField label={d.type === "PERCENT" ? "Percent off" : "Amount off (₹)"} htmlFor="cp-value">
              {number("cp-value", "value", { required: true, min: 1, ...(d.type === "PERCENT" ? { max: 100 } : { step: "0.01" }) })}
            </HlField>
          </div>
          {d.type === "PERCENT" && (
            <HlField label="Most it can take off (₹)" htmlFor="cp-cap" help="Empty = no cap.">
              {number("cp-cap", "cap", { step: "0.01" })}
            </HlField>
          )}
          <HlField label="Discount lasts (months)" htmlFor="cp-months" help="Counted from the first payment. Empty or 0 = that payment only. With auto-renew, a discount covering several payments ends auto-renew after them.">
            {number("cp-months", "months", { max: 120 })}
          </HlField>
          <div className="row2">
            <HlField label="Valid from" htmlFor="cp-from" help="Empty = now.">
              <input id="cp-from" className="input" type="date" value={d.from} onChange={(e) => set("from", e.target.value)} />
            </HlField>
            <HlField label="Expires on" htmlFor="cp-until" help="Usable to the end of this day, India time. Empty = never.">
              <input id="cp-until" className="input" type="date" value={d.until} onChange={(e) => set("until", e.target.value)} />
            </HlField>
          </div>
          <div className="row2">
            <HlField label="Total uses" htmlFor="cp-max" help="Empty = no limit.">{number("cp-max", "maxUses", { min: 1 })}</HlField>
            <HlField label="Uses per healer" htmlFor="cp-per" help="Empty = no limit.">{number("cp-per", "perAccount", { min: 1 })}</HlField>
          </div>
          <Checks legend="Billing periods" help="None ticked = all." options={CYCLES} chosen={d.cycles} onChange={(v) => set("cycles", v)} />
          <Checks legend="Plans" help="None ticked = all." options={(packages ?? []).map((p) => ({ value: p.id, label: p.name }))} chosen={d.packageIds} onChange={(v) => set("packageIds", v)} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Active</span>
            <HlSwitch label="Active" checked={d.active} onChange={(v) => set("active", v)} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: "auto" }}>
            <button className="btn btn-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Coupons, for the super admin. */
export default function CouponsPage() {
  const qc = useQueryClient();
  const can = useCan();
  const [sheet, setSheet] = useState<Coupon | "new" | null>(null);
  const [doomed, setDoomed] = useState<Coupon | null>(null);
  const { data, isLoading, isError } = useQuery<Coupon[]>({
    queryKey: QK,
    queryFn: () => api.get(BASE).then((r) => r.data),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(extractDetail(e) || "Failed to delete", { duration: 8000 }),
  });
  const coupons = Array.isArray(data) ? data : [];

  return (
    <div className="hlx">
      <div className="page-head">
        <div>
          <h1>Coupons</h1>
          <p className="muted" style={{ marginTop: 6 }}>Discount codes for plans.</p>
        </div>
        {can("PACKAGES", "CREATE") && (
          <button className="btn btn-primary" type="button" onClick={() => setSheet("new")}><Plus className="ico" /> New coupon</button>
        )}
      </div>
      {isError && <p className="err">Failed to load coupons.</p>}
      <div className="surface t-wrap">
        <table className="t">
          <thead>
            <tr><th>Code</th><th>Discount</th><th>Lasts</th><th>Expires</th><th className="r">Uses</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {coupons.length === 0 && (
              <tr><td colSpan={7} className="muted" style={{ textAlign: "center" }}>{isLoading ? "Loading…" : "No coupons yet."}</td></tr>
            )}
            {coupons.map((c) => {
              const status = couponStatus(c);
              return (
                <tr key={c.id}>
                  <td data-label="Code"><span className="num" style={{ fontWeight: 600 }}>{c.code}</span></td>
                  <td data-label="Discount">{discountLabel(c)}</td>
                  <td data-label="Lasts">{durationLabel(c)}</td>
                  <td data-label="Expires"><span className="num">{istDay(c.expires_at) || "Never"}</span></td>
                  <td className="r" data-label="Uses"><span className="num">{c.uses}{c.max_redemptions ? ` / ${c.max_redemptions}` : ""}</span></td>
                  <td data-label="Status"><span className={`badge ${status === "Active" ? "ok" : "off"}`}>{status}</span></td>
                  <td className="r" data-label="">
                    <div style={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
                      {can("PACKAGES", "UPDATE") && (
                        <button className="icon-btn" type="button" aria-label={`Edit ${c.code}`} onClick={() => setSheet(c)}><Pencil className="ico" /></button>
                      )}
                      {can("PACKAGES", "DELETE") && (
                        <button className="icon-btn danger" type="button" aria-label={`Delete ${c.code}`} onClick={() => setDoomed(c)}><Trash2 className="ico" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sheet !== null && <CouponSheet initial={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete coupon?"
        description="A coupon that has been used can't be deleted. Switch it off instead."
        confirmLabel="Delete permanently"
        destructive
        loading={remove.isPending}
        onConfirm={() => {
          if (doomed) remove.mutate(doomed.id, { onSettled: () => setDoomed(null) });
        }}
      />
    </div>
  );
}
