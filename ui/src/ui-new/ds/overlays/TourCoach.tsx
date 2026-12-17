import { X } from "lucide-react";
import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Button } from "../actions/Button";
import { ProgressMeter } from "../data/ProgressMeter";
import { useIsPhone } from "../hooks/useBreakpoint";
import { Inline, Stack } from "../layout/Stack";
import { Heading } from "../typography/Heading";
import { Text } from "../typography/Text";

/** Where the highlighted element sits on screen, in viewport pixels. */
export type TourRect = { top: number; left: number; width: number; height: number };

const CARD_WIDTH = 360;
const GAP = 14;
const PAD = 6;

function cardPosition(rect: TourRect | null, isPhone: boolean): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (isPhone) {
    // Docked to the top or the bottom of the screen, on the side away from the highlight.
    const highlightLow = rect ? rect.top + rect.height / 2 > vh * 0.5 : false;
    return highlightLow
      ? { left: 12, right: 12, top: "max(12px, env(safe-area-inset-top))" }
      : { left: 12, right: 12, bottom: "calc(90px + env(safe-area-inset-bottom))" };
  }
  if (!rect) return { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: CARD_WIDTH };
  const left = Math.min(Math.max(16, rect.left), vw - CARD_WIDTH - 16);
  const roomBelow = vh - (rect.top + rect.height);
  // Below the highlight when there is room, else above it; anchored by its bottom edge so the
  // card's own height never pushes it over the highlight.
  return roomBelow > 240
    ? { left, top: rect.top + rect.height + PAD + GAP, width: CARD_WIDTH }
    : { left, bottom: Math.max(16, vh - rect.top + PAD + GAP), width: CARD_WIDTH };
}

/**
 * One step of a guided tour: the page dims, the element the step is about stays lit, and a small
 * card says what it is. Back, Next and Skip move through it; Escape skips. Purely presentational:
 * the tour engine decides the step, the highlight and what the buttons do.
 */
export function TourCoach({
  tourName,
  rect,
  title,
  body,
  step,
  total,
  onBack,
  onNext,
  onSkip,
  nextLabel,
  footer,
}: {
  /** Name of the tour, such as "Patients", read before the step count. */
  tourName: string;
  /** The highlighted element, or null for a step about the whole screen. */
  rect: TourRect | null;
  title: ReactNode;
  body: ReactNode;
  /** 1-based step number. */
  step: number;
  total: number;
  onBack?: () => void;
  onNext: () => void;
  onSkip: () => void;
  /** Label of the forward button; defaults to Next, and Done on the last step. */
  nextLabel?: string;
  /** Extra line under the buttons, such as a way to turn tours off. */
  footer?: ReactNode;
}) {
  const isPhone = useIsPhone();
  const titleId = `tour${useId().replace(/:/g, "")}`;
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, [step, title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);

  const last = step >= total;
  const label = nextLabel ?? (last ? "Done" : "Next");

  return createPortal(
    <div className="hlx fixed inset-0 z-[90]" data-tour-overlay="">
      {/* Blocks the page while the tour is open; the lit element is only shown, not clicked. */}
      <div aria-hidden="true" className={cn("absolute inset-0", !rect && "bg-[rgba(8,5,20,0.62)]")} />
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-[14px] ring-2 ring-[var(--color-primary-light)] transition-all duration-200 ease-out"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgba(8,5,20,0.62)",
          }}
        />
      )}
      <Stack
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        gap="sm"
        className="absolute rounded-2xl bg-[var(--color-popover)] p-4 text-[var(--color-text)] shadow-[var(--hl-shadow-sheet)] ring-1 ring-[var(--hl-hair-strong)]"
        style={cardPosition(rect, isPhone)}
      >
        <Inline justify="between" wrap={false} gap="sm">
          <Text as="span" size="sm" tone="muted">
            {tourName} tour · {step} of {total}
          </Text>
          <button
            type="button"
            aria-label="Skip tour"
            onClick={onSkip}
            className="grid size-7 place-items-center rounded-md text-[var(--color-text-light)] hover:bg-[var(--hl-primary-soft)]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </Inline>
        <ProgressMeter label="Tour progress" value={step} max={total} />
        <Stack gap="2xs">
          <Heading level={2} size="sm" id={titleId}>
            {title}
          </Heading>
          <Text size="sm">{body}</Text>
        </Stack>
        <Inline justify="between" gap="xs" wrap={false} className="pt-1">
          <Button intent="ghost" size="sm" onClick={onSkip}>
            Skip tour
          </Button>
          <Inline gap="xs" wrap={false}>
            {onBack && step > 1 && (
              <Button intent="secondary" size="sm" onClick={onBack}>
                Back
              </Button>
            )}
            <Button ref={nextRef} intent="primary" size="sm" onClick={onNext}>
              {label}
            </Button>
          </Inline>
        </Inline>
        {footer}
      </Stack>
    </div>,
    document.body
  );
}

/** Marks a block that a tour step can point at, for screens whose block has no mark of its own. */
export function TourTarget({ id, children, inline, className }: { id: string; children: ReactNode; inline?: boolean; className?: string }) {
  const Tag = inline ? "span" : "div";
  return (
    <Tag data-tour={id} className={cn(inline && "inline-flex", className)}>
      {children}
    </Tag>
  );
}
