import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { hasAnsweredLanguage } from "@/i18n/storage";
import { fetchReleaseNews, isNewRelease, markReleaseSeen, type ReleaseNews } from "@/lib/release";
import { BulletList, Button, ResponsiveSheet } from "@/ui-new/ds";

/** What changed in the live release, shown once to each healer. Closing it is the last they see of it. */
export function ReleasePopup() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  // Someone new to this browser gets the language question instead, which also skips the release.
  const [known] = useState(() => hasAnsweredLanguage(userId));
  const [news, setNews] = useState<ReleaseNews | null>();

  useEffect(() => {
    if (known) void fetchReleaseNews().then(setNews);
  }, [known]);

  // The screen tour waits while this is on the page, so the popup never opens over it.
  if (known && news === undefined) return <span hidden data-tour-wait="" />;
  if (!news || !isNewRelease(userId, news.version)) return null;

  const close = () => {
    markReleaseSeen(userId, news.version);
    setNews(null);
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(next) => !next && close()}
      title="What's new in HealingARK"
      description="Here's what changed."
      size="sm"
      footer={<Button intent="primary" onClick={close}>Got it</Button>}
    >
      <BulletList items={news.notes} />
    </ResponsiveSheet>
  );
}
