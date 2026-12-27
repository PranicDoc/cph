import type { FieldInfo, ReadValue } from "@/lib/caseImport";
import { Button, Inline, PageCrop, SelectField, Stack, StatusPill, TextAreaField, TextField } from "@/ui-new/ds";

/** Boxes taller than this share of the page are only shown when the healer has to look at them. */
const TALL_BOX = 0.25;

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

/** What the check screen hands to every field: the values with the healer's changes, and how to change one. */
export interface SheetValues {
  values: Map<string, ReadValue>;
  pageImages: string[];
  set: (field: string, value: string) => void;
}

/**
 * One value from the sheet: a control to correct it, the piece of the page it was read from, and, when the
 * reader wasn't sure, a button to say it is right.
 */
export function ValueField({ sheet, field, info, hideCrop }: { sheet: SheetValues; field: string; info: FieldInfo; hideCrop?: boolean }) {
  const read = sheet.values.get(field);
  const value = read?.value ?? "";
  const unsure = read?.sure === "UNSURE";
  const change = (next: string) => sheet.set(field, next);
  const common = { label: info.label, required: info.required };
  const options = info.kind === "yesNo" ? YES_NO : info.options;
  const box = read?.box;
  const showCrop = !hideCrop && !!box && (unsure || (value !== "" && box.h <= TALL_BOX));

  return (
    <Stack gap="xs">
      {options ? (
        <SelectField
          {...common}
          value={value}
          onChange={change}
          options={[{ value: "", label: "Not filled in" }, ...options, ...(value && !options.some((o) => o.value === value) ? [{ value, label: value }] : [])]}
        />
      ) : info.kind === "area" ? (
        <TextAreaField {...common} value={value} onChange={(e) => change(e.target.value)} />
      ) : (
        <TextField
          {...common}
          type={info.kind === "date" ? "date" : "text"}
          inputMode={info.kind === "number" ? "numeric" : undefined}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      )}
      {showCrop && box && <PageCrop src={sheet.pageImages[box.page - 1]} box={box} label={`${info.label} on the sheet`} />}
      {unsure && (
        <Inline gap="xs">
          <StatusPill tone="warning">Please check</StatusPill>
          {(value !== "" || !info.required) && (
            <Button size="sm" onClick={() => change(value)} aria-label={value ? `${info.label} is right` : `Leave ${info.label} empty`}>
              {value ? "It's right" : "Leave it empty"}
            </Button>
          )}
        </Inline>
      )}
    </Stack>
  );
}
