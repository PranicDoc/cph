import { Compass } from "lucide-react";
import { Button, Card, ProgressMeter, Stack, SwitchRow, Text } from "@/ui-new/ds";
import { resetTours } from "@/ui-new/tours/store";
import { useTours } from "@/ui-new/tours/context";

/** Turns screen tours on or off, shows how many have been seen, and lets them all play again. */
export function ToursCard() {
  const tours = useTours();
  if (!tours) return null;
  const { state, tours: list, setOff, userId } = tours;
  const seen = list.filter((t) => state.tours[t.id]).length;
  return (
    <Card title="Screen tours" icon={<Compass />} description="A short guide the first time you open each screen.">
      <Stack gap="md">
        <SwitchRow
          label="Show tours on screens"
          description="Turn off to stop tours opening by themselves. You can still start one from the compass button."
          checked={!state.off}
          onCheckedChange={(on) => setOff(!on)}
        />
        <Stack gap="xs">
          <ProgressMeter label="Tours seen" value={seen} max={list.length} />
          <Text size="sm" tone="muted">
            {seen} of {list.length} screen tours seen
          </Text>
        </Stack>
        <Button intent="secondary" disabled={!userId || seen === 0} onClick={() => resetTours(userId)}>
          Show all tours again
        </Button>
      </Stack>
    </Card>
  );
}
