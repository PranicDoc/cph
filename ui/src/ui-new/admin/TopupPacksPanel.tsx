import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import {
  topupDraftFrom,
  useDeleteTopupPack,
  useSaveTopupPack,
  useTopupPacks,
  type AdminTopupPack,
} from "../../hooks/admin/useTopupPacks";
import { useCan } from "../../hooks/useMyPermissions";
import { rupees } from "../../lib/plans";
import { HlField, HlSwitch } from "../components/Controls";

function PackSheet({ initial, onClose }: { initial?: AdminTopupPack; onClose: () => void }) {
  const [draft] = useState(() => topupDraftFrom(initial));
  const [credits, setCredits] = useState(draft.credits);
  const [list, setList] = useState(draft.list);
  const [offer, setOffer] = useState(draft.offer);
  const [tag, setTag] = useState(draft.tag);
  const [order, setOrder] = useState(draft.order);
  const [active, setActive] = useState(draft.active);
  const save = useSaveTopupPack(initial, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="hl-rsheet">
        <form
          className="hlx"
          style={{ display: "flex", flexDirection: "column", gap: 18, padding: 24, height: "100%", overflowY: "auto" }}
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ credits, list, offer, tag, order, active });
          }}
        >
          <DialogTitle asChild><h2>{initial ? "Edit top-up pack" : "New top-up pack"}</h2></DialogTitle>
          <DialogDescription asChild>
            <p className="muted">The offer price applies for as long as it is set. Bought credits end with the healer's current plan.</p>
          </DialogDescription>
          <HlField label="Credits" htmlFor="tp-credits">
            <input id="tp-credits" className="input num" type="number" min="1" required value={credits} onChange={(e) => setCredits(e.target.value)} />
          </HlField>
          <div className="row2">
            <HlField label="Actual price (₹)" htmlFor="tp-list">
              <input id="tp-list" className="input num" type="number" min="1" step="0.01" required value={list} onChange={(e) => setList(e.target.value)} />
            </HlField>
            <HlField label="Offer price (₹)" htmlFor="tp-offer" help="Empty = no offer.">
              <input id="tp-offer" className="input num" type="number" min="0" step="0.01" value={offer} onChange={(e) => setOffer(e.target.value)} />
            </HlField>
          </div>
          <div className="row2">
            <HlField label="Offer tag" htmlFor="tp-tag">
              <input id="tp-tag" className="input" maxLength={30} value={tag} onChange={(e) => setTag(e.target.value)} />
            </HlField>
            <HlField label="Display order" htmlFor="tp-order">
              <input id="tp-order" className="input num" type="number" value={order} onChange={(e) => setOrder(e.target.value)} />
            </HlField>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>On sale</span>
            <HlSwitch label="On sale" checked={active} onChange={setActive} />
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

/** Super-admin top-up packs, shown under the plans on the Packages page. */
export function TopupPacksPanel() {
  const can = useCan();
  const [sheet, setSheet] = useState<AdminTopupPack | "new" | null>(null);
  const [doomed, setDoomed] = useState<AdminTopupPack | null>(null);
  const { data, isError } = useTopupPacks();
  const remove = useDeleteTopupPack();
  const packs = Array.isArray(data) ? data : [];

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 24 }}>
      <div className="page-head">
        <div>
          <h2>Top-up packs</h2>
          <p className="muted" style={{ marginTop: 4 }}>Sold to healers with an active paid plan.</p>
        </div>
        {can("PACKAGES", "CREATE") && (
          <button className="btn btn-primary" type="button" onClick={() => setSheet("new")}><Plus className="ico" /> New top-up pack</button>
        )}
      </div>
      {isError && <p className="err">Failed to load top-up packs.</p>}
      <div className="surface t-wrap">
        <table className="t">
          <thead>
            <tr><th className="r">Credits</th><th className="r">Actual price</th><th className="r">Offer price</th><th>Offer tag</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {packs.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: "center" }}>No top-up packs yet.</td></tr>}
            {packs.map((p) => (
              <tr key={p.id}>
                <td className="r" data-label="Credits"><span className="num">{p.credits}</span></td>
                <td className="r" data-label="Actual price"><span className="num">{rupees(p.list_price_paise)}</span></td>
                <td className="r" data-label="Offer price"><span className="num">{p.offer_price_paise ? rupees(p.offer_price_paise) : "None"}</span></td>
                <td data-label="Offer tag"><span className="muted">{p.offer_tag ?? "None"}</span></td>
                <td data-label="Status"><span className={`badge ${p.active ? "ok" : "off"}`}>{p.active ? "On sale" : "Off"}</span></td>
                <td className="r" data-label="">
                  <div style={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
                    {can("PACKAGES", "UPDATE") && (
                      <button className="icon-btn" type="button" aria-label={`Edit ${p.credits} credit pack`} onClick={() => setSheet(p)}><Pencil className="ico" /></button>
                    )}
                    {can("PACKAGES", "DELETE") && (
                      <button className="icon-btn danger" type="button" aria-label={`Delete ${p.credits} credit pack`} onClick={() => setDoomed(p)}><Trash2 className="ico" /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheet !== null && <PackSheet initial={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete top-up pack?"
        description="It will no longer be sold. Past purchases are not affected."
        confirmLabel="Delete permanently"
        destructive
        loading={remove.isPending}
        onConfirm={() => {
          if (doomed) remove.mutate(doomed.id, { onSettled: () => setDoomed(null) });
        }}
      />
    </section>
  );
}
