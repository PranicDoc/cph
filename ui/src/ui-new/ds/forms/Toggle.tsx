import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** A bare on/off switch for a table row or a card header, where the row already names what it turns on. */
export function Toggle({
  label,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  /** Read out by screen readers, such as "Disable PRO". */
  label: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Switch
      aria-label={label}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={cn(
        "data-[size=default]:h-6 data-[size=default]:w-10 data-[state=checked]:bg-[var(--color-primary)] data-[state=unchecked]:bg-[var(--hl-hair-strong)] [&_[data-slot=switch-thumb]]:size-5",
        className
      )}
    />
  );
}
