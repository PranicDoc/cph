import { useEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import { inRange, moveTo, numberErrors, numberOf, sameNumberAs, setNumber, swap, type PriorityState } from "@/lib/chakraPriority";

interface Props extends PriorityState {
  onChange: (state: PriorityState) => void;
}

/** How close to the top or bottom of the scrolling panel a drag starts to scroll it, and how fast. */
const EDGE = 48;
const STEP = 10;

/** The close-case priority step: one block per chakra with its number and a drag handle; 1 is the highest. */
export default function PriorityOrder({ order, overrides, onChange }: Props) {
  const [edit, setEdit] = useState<{ name: string; draft: string } | null>(null);
  const [lastTyped, setLastTyped] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  // The drag's window listeners outlive the render that started it, so they read the order from here.
  const orderRef = useRef(order);
  orderRef.current = order;
  const stopDrag = useRef<() => void>(() => {});
  useEffect(() => () => stopDrag.current(), []);

  const errors = numberErrors(order, overrides);
  const invalid = Object.keys(errors).length;
  const blocked = Object.keys(overrides).length > 0;
  // The row that offers the fixes: the last one typed in, if its change is still unresolved.
  const target = lastTyped && overrides[lastTyped] !== undefined ? lastTyped : Object.keys(overrides)[0];
  const partner = target ? sameNumberAs(order, overrides, target)[0] : undefined;
  const resolve = (next: string[]) => onChange({ order: next, overrides: {} });

  const commit = () => {
    if (!edit) return;
    setEdit(null);
    if (edit.draft === "" || Number(edit.draft) === Number(numberOf(order, overrides, edit.name))) return;
    setLastTyped(edit.name);
    onChange(setNumber({ order, overrides }, edit.name, edit.draft));
  };

  /**
   * Listens on the window, not the handle: reordering moves the row in the page, which would drop a
   * pointer capture halfway through the drag.
   */
  const startDrag = (name: string, event: React.PointerEvent) => {
    if (blocked || event.button > 0) return;
    event.preventDefault();
    const panel = listRef.current?.closest<HTMLElement>(".hl-cc-panel-b");
    let y = event.clientY;
    const follow = () => {
      const to = orderRef.current.filter((other) => {
        const box = rows.current.get(other)?.getBoundingClientRect();
        return other !== name && !!box && box.top + box.height / 2 < y;
      }).length;
      if (orderRef.current.indexOf(name) === to) return;
      orderRef.current = moveTo(orderRef.current, name, to);
      onChange({ order: orderRef.current, overrides: {} });
    };
    const move = (e: PointerEvent) => {
      y = e.clientY;
      follow();
    };
    const scroll = window.setInterval(() => {
      if (!panel) return;
      const box = panel.getBoundingClientRect();
      if (y > box.bottom - EDGE) panel.scrollTop += STEP;
      else if (y < box.top + EDGE) panel.scrollTop -= STEP;
      else return;
      follow();
    }, 30);
    const stop = () => {
      window.clearInterval(scroll);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDragging(null);
    };
    stopDrag.current();
    stopDrag.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    setDragging(name);
  };

  return (
    <div className="hl-prio">
      <p className="muted small">1 is the highest priority. Drag a chakra, or type its number. The case PDF lists them in this order.</p>
      <ol ref={listRef} className="hl-prio-list" aria-label="Chakras by priority">
        {order.map((name) => {
          const value = numberOf(order, overrides, name);
          const error = errors[name];
          const errorId = `priority-err-${name.replace(/\s+/g, "-")}`;
          return (
            <li
              key={name}
              ref={(el) => {
                if (el) rows.current.set(name, el);
                else rows.current.delete(name);
              }}
              className="hl-prio-row"
              data-invalid={error ? true : undefined}
              data-dragging={dragging === name || undefined}
            >
              <div className="hl-prio-main">
                <span className="hl-prio-name">{name}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="hl-prio-num"
                  aria-label={`Priority number for ${name}`}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  value={edit?.name === name ? edit.draft : value}
                  onFocus={(e) => {
                    setEdit({ name, draft: value });
                    e.target.select();
                  }}
                  onChange={(e) => setEdit({ name, draft: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                  onBlur={commit}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    e.currentTarget.blur();
                  }}
                />
                <button
                  type="button"
                  className="hl-prio-grip"
                  aria-label={`Drag to move ${name}`}
                  disabled={blocked}
                  onPointerDown={(e) => startDrag(name, e)}
                >
                  <GripVertical aria-hidden="true" />
                </button>
              </div>
              {error && (
                <p id={errorId} role="alert" className="hl-field-err">
                  {error}
                </p>
              )}
              {name === target && (
                <div className="hl-prio-fix">
                  {Object.keys(overrides).length === 1 && partner && inRange(order, value) && (
                    <>
                      <button type="button" className="hl-prio-btn hl-prio-btn-main" onClick={() => resolve(swap(order, name, partner))}>
                        Swap with {partner}
                      </button>
                      <button type="button" className="hl-prio-btn" onClick={() => resolve(moveTo(order, name, Number(value) - 1))}>
                        Move to {value}, shift others
                      </button>
                    </>
                  )}
                  <button type="button" className="hl-prio-btn hl-prio-btn-text" onClick={() => resolve(order)}>
                    Undo
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {invalid > 0 && (
        <div className="hl-prio-bar">
          <span>
            {invalid} {invalid === 1 ? "number needs" : "numbers need"} fixing before you can continue.
          </span>
          <button
            type="button"
            className="hl-prio-btn"
            onClick={() => rows.current.get(partner ?? target!)?.scrollIntoView?.({ block: "center" })}
          >
            Show {partner ?? target}
          </button>
        </div>
      )}
    </div>
  );
}
