import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Stack } from "../layout/Stack";
import { Text } from "../typography/Text";

export type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
};

type FieldProps = {
  label: ReactNode;
  /** Shown under the control; linked to it for screen readers. */
  help?: ReactNode;
  /** Replaces the help text and marks the control invalid. */
  error?: ReactNode;
  required?: boolean;
  /** Label hidden on screen but still spoken, for controls whose purpose is plain from layout. */
  hideLabel?: boolean;
  /** Text at the right of the label, such as "Optional" or a character count. */
  labelAside?: ReactNode;
  id?: string;
  className?: string;
  /**
   * Draws the red error outline around the control itself. For controls that can't take the
   * outline on their own (date pickers, tag and file inputs, multi-picks, checkboxes).
   */
  framed?: boolean;
  /** Receives the props that wire the control to its label, help and error. */
  children: (control: FieldControlProps) => ReactNode;
};

/**
 * Label, control, help and error in one place, wired up for assistive tech. Every form input on a
 * page goes through Field so spacing, wording and error handling match everywhere.
 */
export function Field({ label, help, error, required, hideLabel, labelAside, id, className, framed, children }: FieldProps) {
  const autoId = useId();
  const controlId = id ?? `f${autoId.replace(/:/g, "")}`;
  const noteId = `${controlId}-note`;
  const hasNote = Boolean(error || help);
  return (
    <Stack gap="xs" className={cn("min-w-0", className)}>
      <span className={cn("flex items-center justify-between gap-2", hideLabel && !labelAside && "sr-only")}>
        {/* The star sits beside the label, so the field's name stays the label alone; aria-required says it to screen readers. */}
        <span className={cn("inline-flex items-baseline", hideLabel && "sr-only")}>
          <Label htmlFor={controlId} className="text-[13px] text-[var(--color-text-light)]">
            {label}
          </Label>
          {required && (
            <span aria-hidden="true" className="ml-0.5 text-[13px] text-[var(--color-danger)]">
              *
            </span>
          )}
        </span>
        {/* Outside the label, so a count or switch never becomes part of the field's name. */}
        {labelAside && <span className="ml-auto text-[13px] text-[var(--color-text-light)]">{labelAside}</span>}
      </span>
      {(() => {
        const control = children({
          id: controlId,
          "aria-describedby": hasNote ? noteId : undefined,
          "aria-invalid": error ? true : undefined,
          "aria-required": required ? true : undefined,
        });
        return framed ? <InvalidFrame invalid={Boolean(error)}>{control}</InvalidFrame> : control;
      })()}
      {hasNote && (
        <Text id={noteId} size="xs" tone={error ? "danger" : "muted"} role={error ? "alert" : undefined}>
          {error ?? help}
        </Text>
      )}
    </Stack>
  );
}

/**
 * Class for text-like controls, so Input, Textarea and Select triggers share one look: a clear edge
 * that darkens on hover and turns brand-coloured on focus. A control with an error keeps a red
 * outline, focused or not. `hl-control` tells the shared-component CSS to leave these alone.
 */
export const controlClass =
  "hl-control h-10 w-full rounded-[10px] border-0 bg-[var(--hl-field)] px-3 text-sm text-[var(--color-text)] shadow-none outline-none ring-1 ring-inset ring-[var(--hl-field-line)] transition-[box-shadow] placeholder:text-[var(--color-text-light)]/70 hover:ring-[var(--hl-field-line-hover)] focus-visible:ring-2 focus-visible:ring-[var(--hl-accent-text)] aria-invalid:ring-2 aria-invalid:ring-[var(--color-danger)] aria-invalid:focus-visible:ring-[var(--color-danger)] disabled:opacity-55";

/** The same red outline, drawn around a control that can't take it itself. */
export const invalidFrameClass = "outline outline-2 outline-offset-2 outline-[var(--color-danger)]";

/** Draws the red error outline around a control that can't show it itself. */
export function InvalidFrame({ invalid, children }: { invalid: boolean; children: ReactNode }) {
  return (
    <span data-invalid={invalid ? "true" : undefined} className={cn("block rounded-[12px]", invalid && invalidFrameClass)}>
      {children}
    </span>
  );
}
