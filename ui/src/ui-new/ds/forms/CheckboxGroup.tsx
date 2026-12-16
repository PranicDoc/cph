import type { ReactNode } from "react";
import { Text } from "../typography/Text";
import { CheckboxRow } from "./CheckboxRow";

/** Several ticks under one heading, such as which plans a coupon covers. */
export function CheckboxGroup<T extends string>({
  legend,
  help,
  options,
  chosen,
  onChange,
}: {
  legend: ReactNode;
  help?: ReactNode;
  options: { value: T; label: ReactNode }[];
  chosen: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-1 text-[13px] font-medium text-[var(--color-text)]">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2.5">
        {options.map((o) => (
          <CheckboxRow
            key={o.value}
            label={o.label}
            checked={chosen.includes(o.value)}
            onCheckedChange={(on) => onChange(on ? [...chosen, o.value] : chosen.filter((v) => v !== o.value))}
          />
        ))}
      </div>
      {help && (
        <Text size="xs" tone="muted">
          {help}
        </Text>
      )}
    </fieldset>
  );
}
