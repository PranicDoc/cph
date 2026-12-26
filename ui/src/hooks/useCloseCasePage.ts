import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import type { Patient } from "@/context/PatientContext";
import type { HPUTable } from "@/interfaces";
import { useProtocolColors, useProtocolUnderstanding } from "@/hooks/useProtocolUnderstanding";
import { useCaseClosure } from "@/hooks/useCaseClosure";
import { useUsualPicks } from "@/hooks/useUsualPicks";
import type { PriorityState } from "@/lib/chakraPriority";
import { useHpuBatchSize } from "@/hooks/useHpuBatchSize";
import { useUnsavedChangesPrompt } from "@/hooks/useUnsavedChangesPrompt";
import { useApprovedEditGuard } from "@/hooks/useApprovedEditGuard";

export const hasReason = (row: HPUTable) => !!row.reason?.trim();

/**
 * Everything closing a case does, shared by the close-case screens: the scanned chakras with their
 * reason and colours (sent in batches), the priority order, the wrap-up, and the leave warning.
 * Edited chakras are collected and sent together: "Save and next" appears once a batch (the healer's
 * setting) is full or on the last chakra. Every save carries all chakras that have a reason; "Close
 * case" saves them all and closes the case.
 */
export function useCloseCasePage() {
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
    queryClient.invalidateQueries({ queryKey: ["certification"] });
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


  /** Records an edit of the selected chakra, so the next save carries it. */
  const editRow = <K extends keyof HPUTable>(field: K, value: HPUTable[K]) => {
    if (field === "reason" && String(value ?? "").trim()) setReasonError(null);
    updateRow(selected, field, value);
    const edit = ++editCount.current;
    setDirty((current) => ({ ...current, [row.chakra]: edit }));
  };

  return {
    navigate,
    patient,
    rows,
    ready,
    loading,
    priority,
    colors,
    picksFor,
    approvedEdit,
    closure,
    selected,
    detailOpen,
    reasonError,
    setReasonError,
    setPanel,
    panel,
    headingRef,
    rowRefs,
    batch,
    dirty,
    setDirty,
    editCount,
    dirtyCount,
    orderDirty,
    overrides,
    orderBlocked,
    leaving,
    done,
    allDone,
    unsaved,
    busy,
    hasPriority,
    wrapIndex,
    isPriority,
    isWrapUp,
    row,
    nameOf,
    changeOrder,
    open,
    openNext,
    backToList,
    send,
    canSave,
    willSave,
    saveAndNext,
    closeCase,
    save,
    updateRow,
    editRow,
  };
}
