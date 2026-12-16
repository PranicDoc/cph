import { Check, Pencil, Settings2, X } from "lucide-react";
import { useState } from "react";
import { useAdminGlobalConfig, useUpdateGlobalConfig, type CreditConfigEntry } from "@/hooks/admin/useAdminGlobalConfig";
import { useCan } from "@/hooks/useMyPermissions";
import { shortDate } from "@/ui-new/lib/format";
import { Banner, Card, EmptyState, IconButton, Inline, List, Page, PageHeader, Skeleton, Stack, Tag, Text, TextField } from "@/ui-new/ds";

/** One setting, edited and saved on its own row. */
function ConfigRow({ entry, canEdit }: { entry: CreditConfigEntry; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.config_value);
  const update = useUpdateGlobalConfig();
  const save = async () => {
    await update.mutateAsync({ key: entry.config_key, value: draft });
    setEditing(false);
  };
  const cancel = () => {
    setDraft(entry.config_value);
    setEditing(false);
  };
  return (
    <Inline as="li" justify="between" align="center" gap="md" className="py-4">
      <Stack gap="2xs" className="min-w-[min(100%,260px)] flex-1">
        <Text weight="semibold" className="font-mono text-[13.5px] break-all">
          {entry.config_key}
        </Text>
        {entry.description && (
          <Text size="sm" tone="muted">
            {entry.description}
          </Text>
        )}
      </Stack>
      <Inline gap="sm" wrap={false}>
        {editing ? (
          <TextField
            label={`Value for ${entry.config_key}`}
            hideLabel
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") cancel();
            }}
            className="w-32 font-mono tabular-nums"
          />
        ) : (
          <Tag tone="neutral" className="h-8 px-3 font-mono text-sm normal-case tracking-normal">
            {entry.config_value}
          </Tag>
        )}
        <Text as="span" size="xs" tone="muted" numeric className="hidden min-w-20 sm:inline">
          {shortDate(entry.updated_at)}
        </Text>
        {editing ? (
          <>
            <IconButton label={`Save ${entry.config_key}`} icon={<Check />} intent="secondary" disabled={update.isPending} onClick={save} />
            <IconButton label={`Cancel editing ${entry.config_key}`} icon={<X />} intent="danger" onClick={cancel} />
          </>
        ) : (
          canEdit && <IconButton label={`Edit ${entry.config_key}`} icon={<Pencil />} onClick={() => setEditing(true)} />
        )}
      </Inline>
    </Inline>
  );
}

/** The credit settings that apply to every clinic, each edited and saved on its own row. */
export default function GlobalConfigScreen() {
  const { data, isLoading, isError } = useAdminGlobalConfig();
  const canEdit = useCan()("GLOBAL_CONFIG", "UPDATE");
  return (
    <Page width="default">
      <PageHeader
        eyebrow="Settings"
        title="Global credit config"
        description="Changes apply to all clinics. Cached values refresh within about 2 minutes."
      />
      {isError && <Banner tone="danger">Failed to load config.</Banner>}
      <Card title="Credit settings" description={canEdit ? "Pick a value to change it. Each row saves on its own." : "You can view these settings but not change them."}>
        {isLoading ? (
          <Stack gap="sm" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </Stack>
        ) : data && data.length > 0 ? (
          <List label="Credit settings">
            {data.map((entry) => (
              <ConfigRow key={entry.config_key} entry={entry} canEdit={canEdit} />
            ))}
          </List>
        ) : (
          !isError && <EmptyState icon={<Settings2 />} title="No settings yet" description="Settings show here once the server defines them." />
        )}
      </Card>
    </Page>
  );
}
