import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** A checkbox with its label, for one yes/no choice such as "Don't show this again". */
export function CheckboxRow({
  label,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  label: ReactNode;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(next) => onCheckedChange(next === true)} />
      <Label htmlFor={id} className="text-sm font-normal text-[var(--color-text)]">
        {label}
      </Label>
    </span>
  );
}
