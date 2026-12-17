import type { ReactNode } from "react";
import { SingleSelect, type SingleSelectOption } from "@/components/ui/single-select";
import { cn } from "@/lib/utils";
import { controlClass, Field } from "./Field";

/** Labelled single choice from a list. Turn on `searchable` past about ten options. */
export function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  help,
  error,
  required,
  hideLabel,
  labelAside,
  disabled,
  searchable,
  id,
  className,
}: {
  label: ReactNode;
  value: string;
  onChange: (next: string) => void;
  options: SingleSelectOption[];
  placeholder?: string;
  help?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  hideLabel?: boolean;
  /** Small control or note at the right of the label. */
  labelAside?: ReactNode;
  disabled?: boolean;
  searchable?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <Field label={label} help={help} error={error} required={required} hideLabel={hideLabel} labelAside={labelAside} id={id} className={className}>
      {(control) => (
        <SingleSelect
          id={control.id}
          aria-invalid={control["aria-invalid"]}
          aria-describedby={control["aria-describedby"]}
          aria-required={control["aria-required"]}
          value={value}
          onChange={onChange}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
          searchable={searchable}
          aria-label={typeof label === "string" ? label : undefined}
          className={cn(controlClass, "flex items-center justify-between gap-2 text-left")}
        />
      )}
    </Field>
  );
}
