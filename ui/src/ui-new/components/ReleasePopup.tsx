import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { hasAnsweredLanguage } from "@/i18n/storage";
import { hasReleaseNews, markReleaseSeen, releaseNotes } from "@/lib/release";
import { BulletList, Button, ResponsiveSheet } from "@/ui-new/ds";

/** What changed in this release, shown once to each healer. Closing it is the last they see of it. */
export function ReleasePopup() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  // Someone new to this browser gets the language question instead, which also marks the release as seen.
  const [open, setOpen] = useState(() => hasAnsweredLanguage(userId) && hasReleaseNews(userId));

  const close = () => {
    markReleaseSeen(userId);
    setOpen(false);
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title="What's new in HealingARK"
      description="Here's what changed."
      size="sm"
      footer={<Button intent="primary" onClick={close}>Got it</Button>}
    >
      <BulletList items={releaseNotes()} />
    </ResponsiveSheet>
  );
}
