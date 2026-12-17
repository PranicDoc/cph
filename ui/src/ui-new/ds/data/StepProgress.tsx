import { cn } from "@/lib/utils";
import { Inline, Stack } from "../layout/Stack";
import { Text } from "../typography/Text";

/** Where a multi-step flow stands: "Step 2 of 4", the step's name and a segmented bar. */
export function StepProgress({ steps, current, className }: { steps: string[]; current: number; className?: string }) {
  const position = Math.min(Math.max(current, 0), steps.length - 1);
  return (
    <Stack gap="xs" className={className}>
      <Inline justify="between" gap="sm">
        <Text size="sm" weight="semibold">
          Step {position + 1} of {steps.length}
        </Text>
        <Text size="sm" tone="muted">
          {steps[position]}
        </Text>
      </Inline>
      <ol data-tour="steps" aria-label="Progress" className="m-0 flex list-none gap-1.5 p-0">
        {steps.map((label, i) => (
          <li
            key={label}
            aria-current={i === position ? "step" : undefined}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors",
              i <= position ? "bg-[linear-gradient(90deg,var(--color-primary-light),var(--color-primary))]" : "bg-[var(--hl-hair-strong)]"
            )}
          >
            <span className="sr-only">
              {label}
              {i < position ? " (done)" : i === position ? " (current)" : ""}
            </span>
          </li>
        ))}
      </ol>
    </Stack>
  );
}
