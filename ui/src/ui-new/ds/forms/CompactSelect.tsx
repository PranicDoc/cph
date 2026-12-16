import { useId } from "react";
import { cn } from "@/lib/utils";

/** A small labelled dropdown for a setting that sits beside other content, such as how often to save. */
export function CompactSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const id = useId();
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <label htmlFor={id} className="text-[13px] leading-5 text-[var(--color-text-light)]">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-[var(--hl-hair-strong)] bg-[var(--hl-field)] px-2 text-sm text-[var(--color-text)]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
