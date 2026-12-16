import { Sparkles } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useRevamp } from "./useRevamp";

/**
 * The single button that turns the revamped UI on or off, shown on the Profile page in both looks.
 * Kept free of either look's components so it can sit on both until the old UI is removed.
 */
export function RevampToggle() {
  const { enabled, available, setEnabled } = useRevamp();
  if (!available) return null;
  return (
    <div className="hl-surface flex items-center gap-3 rounded-2xl p-4">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--hl-primary-soft)] text-[var(--hl-accent-text)]">
        <Sparkles className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <Label htmlFor="revamp-toggle" className="text-sm font-semibold text-[var(--color-text)]">
          Try the new look
        </Label>
        <span className="block text-xs text-[var(--color-text-light)]">
          A redesigned Healing Ark. Saved on this device only; turn it off any time.
        </span>
      </span>
      <Switch id="revamp-toggle" checked={enabled} onCheckedChange={setEnabled} />
    </div>
  );
}
