import { useHealerProfile, useUpdateReleaseEmails } from "@/hooks/useHealerProfile";
import { Card, SwitchRow } from "@/ui-new/ds";

/** Turns the "what's new" emails on or off. The emails link here. */
export function ReleaseEmailsCard() {
  const { data: profile } = useHealerProfile();
  const save = useUpdateReleaseEmails();
  return (
    <Card title="Emails">
      <SwitchRow
        label="What's new emails"
        description="An occasional email about changes you'll notice in HealingARK."
        checked={profile?.releaseEmails ?? true}
        onCheckedChange={(on) => save.mutate(on)}
        disabled={!profile || save.isPending}
      />
    </Card>
  );
}
