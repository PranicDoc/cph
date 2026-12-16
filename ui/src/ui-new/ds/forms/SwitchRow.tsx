import { useId, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Stack } from "../layout/Stack";
import { Text } from "../typography/Text";

/** A setting that turns on or off, with its name and an optional line on what it does. */
export function SwitchRow({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = `sw${useId().replace(/:/g, "")}`;
  return (
    <div className={cn("flex items-center justify-between gap-4 py-1", className)}>
      <Stack gap="none" className="min-w-0">
        <Text as="label" htmlFor={id} weight="medium" className="cursor-pointer">
          {label}
        </Text>
        {description && <Text size="sm" tone="muted" id={`${id}-d`}>{description}</Text>}
      </Stack>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={description ? `${id}-d` : undefined}
        className="data-[size=default]:h-6 data-[size=default]:w-10 data-[state=checked]:bg-[var(--color-primary)] data-[state=unchecked]:bg-[var(--hl-hair-strong)] [&_[data-slot=switch-thumb]]:size-5"
      />
    </div>
  );
}
