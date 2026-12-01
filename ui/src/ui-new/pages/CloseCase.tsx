import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Patient } from "@/context/PatientContext";
import type { HPUTable } from "@/interfaces";
import { useProtocolColors, useProtocolUnderstanding } from "@/hooks/useProtocolUnderstanding";
import { useCaseClosure } from "@/hooks/useCaseClosure";
import { useUsualPicks } from "@/hooks/useUsualPicks";
import ChakraDetail from "../closure/ChakraDetail";
import PriorityOrder from "../closure/PriorityOrder";
import type { PriorityState } from "@/lib/chakraPriority";
import WrapUp from "../closure/WrapUp";
import { PickerHost } from "../closure/pickerHost";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { HPU_BATCH_CHOICES, useHpuBatchSize } from "@/hooks/useHpuBatchSize";
import { useUnsavedChangesPrompt } from "@/hooks/useUnsavedChangesPrompt";
import { useApprovedEditGuard } from "@/hooks/useApprovedEditGuard";

const hasReason = (row: HPUTable) => !!row.reason?.trim();

/**
 * New-view close-case page: a list of the scanned chakras (then "Priority order" when there is more
 * than one, and a last "Wrap up" step) on the left, the selected one on the right; on a phone the list and the selected item are separate screens.
 * Edited chakras are collected and sent together: "Save and next" appears once a batch (the healer's
 * setting) is full or on the last chakra, otherwise the button just says "Next". Every save carries all
 * chakras that have a reason (the server refuses one without, and a save replaces the whole set, so it
 * waits while a chakra saved before lacks one); "Close case" saves them all and closes the case.
 * Leaving with unsaved chakras asks first.
 */
export default function CloseCase() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { healingCaseId = "" } = useParams<{ healingCaseId: string }>();
  const patient = (useLocation().state as { patient?: Patient } | null)?.patient;
  const { rows, ready, loading, savedChakras, updateRow, save, priority, setPriority } = useProtocolUnderstanding(healingCaseId);
  const colors = useProtocolColors();
  const picksFor = useUsualPicks(healingCaseId);
  // Saving the chakras or the closure changes the case, so an approved review is dismissed: ask first.
  const approvedEdit = useApprovedEditGuard(healingCaseId);
  const closure = useCaseClosure(healingCaseId, () => {
    queryClient.invalidateQueries({ queryKey: ["patients"] });
    navigate(-1);
  });
  // After the chakras come the priority step (with more than one chakra) and the wrap-up step. On phones the list shows until an item is opened.
  const [selected, setSelected] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  // The chakra whose missing reason blocked "Save and next"; cleared when the healer types one.
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  // Where focus goes after the selected item or the phone view changes.
  const focusTo = useRef<"heading" | "row" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const target = focusTo.current;
    focusTo.current = null;
    if (target === "heading") headingRef.current?.focus();
    else if (target === "row") rowRefs.current[selected]?.focus();
  }, [selected, detailOpen]);

  const batch = useHpuBatchSize();
  // Chakras edited since they were last sent, each with the number of its latest edit, so a save only
  // clears what it actually carried.
  const [dirty, setDirty] = useState<Record<string, number>>({});
  const editCount = useRef(0);
  const dirtyCount = Object.keys(dirty).length;
  const saveable = rows.filter((r) => dirty[r.chakra] !== undefined && hasReason(r)).length;
  // The number of the latest unsent reorder, or null when the order is as saved.
  const [orderEdit, setOrderEdit] = useState<number | null>(null);
  // Typed priority numbers that clash or are out of range. Kept here so they survive changing step.
  const [overrides, setOverrides] = useState<PriorityState["overrides"]>({});
  const orderBlocked = Object.keys(overrides).length > 0;
  const orderDirty = orderEdit !== null;
  const leaving = useUnsavedChangesPrompt(dirtyCount > 0 || orderDirty || orderBlocked);

  const done = rows.filter(hasReason).length;
  const allDone = ready && done === rows.length;
  // Saving without these would erase what was saved for them, so Save and next waits (Close case
  // saves everything once every chakra has a reason).
  const unsaved = rows.filter((r) => savedChakras.includes(r.chakra) && !hasReason(r));
  const busy = save.isPending || closure.closeMutation.isPending;
  const hasPriority = priority.length > 1;
  const wrapIndex = rows.length + (hasPriority ? 1 : 0);
  const isPriority = hasPriority && selected === rows.length;
  const isWrapUp = selected >= wrapIndex;
  const row = rows[selected];
  const nameOf = (i: number) => (i >= wrapIndex ? "Wrap up" : i >= rows.length ? "Priority order" : rows[i].chakra);
  const changeOrder = (next: PriorityState) => {
    setOverrides(next.overrides);
    if (next.order.every((chakra, i) => chakra === priority[i])) return;
    setPriority(next.order);
    setOrderEdit(++editCount.current);
  };

  const open = (i: number) => {
    focusTo.current = "heading";
    setSelected(i);
    setDetailOpen(true);
  };
  const openNext = () => {
    focusTo.current = "heading";
    setSelected((s) => s + 1);
    setDetailOpen(true);
  };
  const backToList = () => {
    focusTo.current = "row";
    setDetailOpen(false);
  };
  /**
   * Sends `selections` (every row when left out), marks them saved, then runs `then`. The mark is applied
   * before `then`, so the leave warning cannot stop what follows; `keepGuard` leaves it until afterwards,
   * for releasing a navigation the warning is already holding.
   */
  const send = (selections: HPUTable[] | undefined, then: () => void, keepGuard = false) => {
    const sent = (selections ?? rows).map((r) => [r.chakra, dirty[r.chakra]] as const);
    const sentOrder = orderEdit;
    approvedEdit.guard(() =>
      save.mutate(selections, {
        onSuccess: () => {
          if (keepGuard) then();
          flushSync(() => {
            setDirty((current) => {
              const left = { ...current };
              for (const [chakra, edit] of sent) if (left[chakra] === edit) delete left[chakra];
              return left;
            });
            setOrderEdit((current) => (current === sentOrder ? null : current));
          });
          if (!keepGuard) then();
        },
      })
    );
  };
  // A save needs at least one chakra with a reason, even when only the order changed.
  const canSave = (saveable > 0 || (orderDirty && done > 0)) && unsaved.length === 0 && !orderBlocked;
  // A full batch is sent; so is whatever is left on the last chakra and the priority step.
  const willSave = canSave && (saveable >= batch.size || selected >= rows.length - 1);
  const saveAndNext = () => {
    if (isPriority) return willSave ? send(rows.filter(hasReason), openNext) : openNext();
    if (!hasReason(row)) return setReasonError(row.chakra);
    setReasonError(null);
    if (!willSave) return openNext();
    send(rows.filter(hasReason), openNext);
  };
  // The button is always clickable (also to save an existing closure again with nothing changed:
  // the server recomputes the healing count and date). It only refuses while a chakra has no reason.
  const closeCase = () => {
    const missing = rows.find((r) => !hasReason(r));
    if (missing) {
      toast.error(`Add a reason for ${missing.chakra} (and every other chakra) before closing the case`);
      return;
    }
    if (orderBlocked) {
      toast.error("Fix the priority order numbers before closing the case");
      return;
    }
    if (rows.length === 0) return approvedEdit.guard(() => closure.closeMutation.mutate());
    send(undefined, () => closure.closeMutation.mutate());
  };

  const closeButton = (className: string) => (
    <Button
      type="button"
      className={className}
      onClick={closeCase}
      disabled={!closure.loaded || busy}
    >
      {closure.closeMutation.isPending ? "Closing..." : "Close case"}
    </Button>
  );
  const status = (r: HPUTable | null) => {
    const [tone, label] = r ? (hasReason(r) ? ["ok", "Done"] : ["warn", "To do"]) : ["off", "Last"];
    return <span className={`hl-badge hl-badge-${tone}`}>{label}</span>;
  };
  const listRow = (r: HPUTable | null, i: number) => (
    <button
      key={r?.chakra ?? "wrap-up"}
      type="button"
      className={`hl-cc-row${r ? "" : " hl-cc-last"}`}
      aria-current={selected === i ? "step" : undefined}
      disabled={busy}
      ref={(el) => {
        rowRefs.current[i] = el;
      }}
      onClick={() => open(i)}
    >
      <span className="min-w-0 flex-1">
        <span className="hl-cc-name">{r ? r.chakra : "Wrap up"}</span>
        <span className="hl-cc-sum">{r ? (hasReason(r) ? r.reason : "Needs a reason") : "Protocols, comments, continued?"}</span>
      </span>
      <span className="flex items-center gap-2">
        {status(r)}
        <ChevronRight className="hl-cc-chev md:hidden" aria-hidden="true" />
      </span>
    </button>
  );

  return (
    <div className="hlx hl-ccp mx-auto max-w-6xl" data-view={detailOpen ? "detail" : "list"}>
      <header className="hl-cc-head">
        <div className="flex flex-col gap-1">
          <button type="button" className="hl-cc-back" onClick={() => navigate(-1)}>
            Back to session
          </button>
          <h1>{patient ? `Close case for ${patient.firstName} ${patient.lastName}` : "Close case"}</h1>
          <p className="muted">Say why you worked on each chakra and the colours you used. Then wrap up.</p>
          {closure.loadFailed && (
            <p role="alert" className="text-danger small">
              Couldn't load this case's closure details. Reload the page to close the case.
            </p>
          )}
        </div>
        <div className="max-md:hidden">{closeButton("hl-btn44")}</div>
      </header>

      <div className="hl-cc">
        <nav aria-label="Close case steps" className="hl-cc-list">
          <div className="hl-cc-list-h">
            <strong className="max-md:hidden">Chakras</strong>
            <span className="muted small">{loading ? "Loading..." : `${done} of ${rows.length} done`}</span>
            <div
              className="hl-prog"
              role="progressbar"
              aria-label="Chakras done"
              aria-valuemin={0}
              aria-valuemax={rows.length}
              aria-valuenow={done}
            >
              <i style={{ width: rows.length ? `${(done / rows.length) * 100}%` : "100%" }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2">
            <label className="muted small flex items-center gap-2">
              Save after
              <select
                value={batch.choice}
                onChange={(e) => batch.setChoice(e.target.value)}
                className="h-9 rounded-md border border-border bg-card px-2 text-sm"
              >
                {HPU_BATCH_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            {dirtyCount > 0 ? (
              <span className="small muted">{dirtyCount} not saved yet</span>
            ) : (
              orderDirty && <span className="small muted">Order not saved yet</span>
            )}
          </div>
          <div className="hl-cc-rows">
            {rows.map((r, i) => listRow(r, i))}
            {hasPriority && (
              <button
                type="button"
                className="hl-cc-row hl-cc-last"
                aria-current={isPriority ? "step" : undefined}
                disabled={busy}
                ref={(el) => {
                  rowRefs.current[rows.length] = el;
                }}
                onClick={() => open(rows.length)}
              >
                <span className="min-w-0 flex-1">
                  <span className="hl-cc-name">Priority order</span>
                  <span className="hl-cc-sum">{orderBlocked ? "Numbers need fixing" : "Highest priority first"}</span>
                </span>
                <span className="flex items-center gap-2">
                  {orderBlocked && <span className="hl-badge hl-badge-warn">Fix</span>}
                  <ChevronRight className="hl-cc-chev md:hidden" aria-hidden="true" />
                </span>
              </button>
            )}
          </div>
          {listRow(null, wrapIndex)}
        </nav>

        <section ref={setPanel} className="hl-cc-panel">
          {ready && (
            <>
              <div className="hl-cc-panel-h">
                <button type="button" className="hl-cc-all md:hidden" onClick={backToList}>
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  All chakras
                </button>
                <div className="flex items-baseline gap-2 max-md:justify-between">
                  <h2 ref={headingRef} tabIndex={-1}>
                    {nameOf(selected)}
                  </h2>
                  {isWrapUp ? (
                    <span className={`small ${allDone ? "hl-ok-text" : "muted"}`}>
                      {done} of {rows.length} chakras done
                    </span>
                  ) : isPriority ? (
                    <span className="muted small">{priority.length} chakras</span>
                  ) : (
                    <span className="muted small">
                      <span className="max-md:hidden">chakra </span>
                      {selected + 1} of {rows.length}
                    </span>
                  )}
                </div>
              </div>
              <div className="hl-cc-panel-b">
                {isWrapUp ? (
                  <WrapUp closure={closure} />
                ) : isPriority ? (
                  <PriorityOrder order={priority} overrides={overrides} onChange={changeOrder} />
                ) : (
                  <PickerHost.Provider value={panel}>
                    <ChakraDetail
                      key={row.chakra}
                      row={row}
                      colors={colors}
                      picksFor={picksFor}
                      showError={reasonError === row.chakra}
                      onChange={(field, value) => {
                        if (field === "reason" && String(value ?? "").trim()) setReasonError(null);
                        updateRow(selected, field, value);
                        const edit = ++editCount.current;
                        setDirty((current) => ({ ...current, [row.chakra]: edit }));
                      }}
                    />
                  </PickerHost.Provider>
                )}
              </div>
              <div className="hl-cc-foot">
                {selected > 0 ? (
                  <Button type="button" variant="outline" className="hl-cc-prev" onClick={() => open(selected - 1)} disabled={busy}>
                    <ChevronLeft aria-hidden="true" />
                    <span className="hl-cc-prev-label">{nameOf(selected - 1)}</span>
                  </Button>
                ) : (
                  <span />
                )}
                {isWrapUp ? (
                  closeButton("hl-cc-next")
                ) : (
                  <Button type="button" className="hl-cc-next" onClick={saveAndNext} disabled={busy || (isPriority && orderBlocked)}>
                    {save.isPending ? (
                      "Saving..."
                    ) : (
                      <span className="truncate">
                        {willSave ? "Save and next" : "Next"}
                        <span className="hl-cc-next-name">: {nameOf(selected + 1)}</span>
                      </span>
                    )}
                    {!save.isPending && <ChevronRight aria-hidden="true" />}
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {!detailOpen && <div className="hl-cc-pin md:hidden">{closeButton("hl-btn48 w-full")}</div>}
      <Dialog open={leaving.state === "blocked"} onOpenChange={(open) => !open && leaving.reset?.()}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Chakras not saved yet</DialogTitle>
          <DialogDescription>
            {orderBlocked
              ? "Fix the priority order numbers before saving, or leave without saving."
              : unsaved.length > 0
              ? `Add a reason for ${unsaved[0].chakra} before saving, or leave without saving.`
              : "Chakras without a reason can't be saved. The others can be saved before you leave."}
          </DialogDescription>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => leaving.reset?.()}>
              Stay
            </Button>
            <Button type="button" variant="outline" onClick={() => leaving.proceed?.()}>
              Leave without saving
            </Button>
            <Button
              type="button"
              disabled={!canSave || busy}
              onClick={() => send(rows.filter(hasReason), () => leaving.proceed?.(), true)}
            >
              Save and leave
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {approvedEdit.dialog}
    </div>
  );
}
