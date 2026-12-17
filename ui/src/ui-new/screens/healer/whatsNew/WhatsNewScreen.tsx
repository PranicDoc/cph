import { Sparkles } from "lucide-react";
import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { BulletList, Card, Page, PageHeader, Stack, Tag, Text, TourTarget } from "@/ui-new/ds";
import { markWhatsNewRead } from "@/ui-new/tours/store";
import { WHATS_NEW } from "@/ui-new/tours/whatsNew";

const formatDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Changes people will notice in the app, newest first. Opening it marks them all as read. */
export default function WhatsNewScreen() {
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : "";
  const latest = WHATS_NEW[0];

  useEffect(() => {
    if (userId && latest) markWhatsNewRead(userId, latest.id);
  }, [userId, latest]);

  return (
    <Page width="default">
      <PageHeader eyebrow="Updates" title="What's new" description="Changes you'll notice in HealingARK, newest first." />
      <Stack gap="md">
        {WHATS_NEW.map((entry, i) => {
          const card = (
            <Card
              key={entry.id}
              title={entry.title}
              icon={<Sparkles />}
              titleLevel={2}
              actions={i === 0 ? <Tag tone="brand">Latest</Tag> : undefined}
            >
              <Stack gap="sm">
                <Text size="sm" tone="muted">
                  {formatDay(entry.date)}
                </Text>
                <Text>{entry.summary}</Text>
                <BulletList items={entry.points} />
              </Stack>
            </Card>
          );
          return i === 0 ? (
            <TourTarget key={entry.id} id="whats-new-latest">
              {card}
            </TourTarget>
          ) : (
            card
          );
        })}
      </Stack>
    </Page>
  );
}
