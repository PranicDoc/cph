import { ArrowLeft, FileText, Plus, ScrollText } from "lucide-react";
import { useId, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  useActivePolicyVersions,
  useConsentTypes,
  useCreateConsentType,
  usePublishPolicyVersion,
  useToggleConsentTypeActive,
  useToggleConsentTypeMandatory,
  type ConsentTypeResponse,
  type PolicyVersionResponse,
} from "@/hooks/admin/useLegalDocuments";
import { useCan } from "@/hooks/useMyPermissions";
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  DocumentText,
  EmptyState,
  Form,
  Grid,
  Heading,
  IconTile,
  Inline,
  List,
  ListRow,
  MasterDetail,
  Page,
  PageHeader,
  ResponsiveSheet,
  SegmentedControl,
  Skeleton,
  Stack,
  StatusPill,
  SwitchRow,
  Text,
  TextAreaField,
  TextField,
  Toggle,
} from "@/ui-new/ds";
import { shortDate } from "@/ui-new/lib/format";

type Source = "paste" | "upload";

function PublishSheet({ type, onClose }: { type: ConsentTypeResponse; onClose: () => void }) {
  const formId = useId();
  const [source, setSource] = useState<Source>("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const publish = usePublishPolicyVersion();

  const pick = (next: Source) => {
    setSource(next);
    setText("");
    setFile(null);
    setError("");
  };
  const submit = async () => {
    const hasText = text.trim().length > 0;
    if (hasText && file) return setError("Provide either pasted text or a file, not both.");
    if (!hasText && !file) return setError(source === "paste" ? "Paste the document text first." : "Choose a file first.");
    setError("");
    try {
      await publish.mutateAsync({ consentType: type.key, content: hasText ? text : undefined, file: file ?? undefined });
      onClose();
    } catch {
      // The hook already shows the error toast; keep the sheet open with the text intact.
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      size="lg"
      title="Publish new version"
      description={`${type.label}. Healers see the new version the next time they sign in.`}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" type="submit" form={formId} loading={publish.isPending}>
            Publish version
          </Button>
        </>
      }
    >
      <Form id={formId} onSubmit={submit}>
        <SegmentedControl
          label="Source"
          value={source}
          onChange={pick}
          segments={[
            { value: "paste", label: "Paste text" },
            { value: "upload", label: "Upload file" },
          ]}
        />
        {source === "paste" ? (
          <TextAreaField label="Document content (Markdown)" className="min-h-64 font-mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} />
        ) : (
          <TextField
            label="Upload a Markdown or text file (.md, .txt)"
            type="file"
            accept=".md,.txt"
            className="pt-2"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        )}
        {error && <Banner tone="danger">{error}</Banner>}
      </Form>
    </ResponsiveSheet>
  );
}

function AddTypeSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (key: string) => void }) {
  const formId = useId();
  const [name, setName] = useState("");
  const create = useCreateConsentType();
  const submit = async () => {
    if (!name.trim()) return;
    try {
      const created = await create.mutateAsync({ label: name });
      onCreated(created.key);
      onClose();
    } catch {
      // The hook already shows the error toast; keep the name so it can be fixed.
    }
  };
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      title="Add consent form"
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" type="submit" form={formId} disabled={!name.trim()} loading={create.isPending}>
            Add consent form
          </Button>
        </>
      }
    >
      <Form id={formId} onSubmit={submit}>
        <TextField
          label="Form name"
          autoFocus
          placeholder="e.g. Photo Release Consent"
          help="The internal identifier is generated from the name automatically."
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Form>
    </ResponsiveSheet>
  );
}

function TypeControls({ type, isSuperAdmin, onDeactivated }: { type: ConsentTypeResponse; isSuperAdmin: boolean; onDeactivated: () => void }) {
  const toggleMandatory = useToggleConsentTypeMandatory();
  const toggleActive = useToggleConsentTypeActive();
  const [confirm, setConfirm] = useState(false);

  if (!type.active) {
    return (
      <Banner
        tone="warning"
        title="This consent form is deactivated"
        actions={
          <Button intent="primary" size="sm" loading={toggleActive.isPending} onClick={() => toggleActive.mutate({ id: type.id, value: true })}>
            Reactivate
          </Button>
        }
      >
        Its published versions and healers' recorded acceptances were preserved while it was inactive.
      </Banner>
    );
  }
  if (type.systemDefined && !isSuperAdmin) return null;
  return (
    <Card padding="md">
      <Inline justify="between" gap="md">
        <SwitchRow
          className="min-w-0 flex-1 basis-64"
          label="Required at registration"
          description={
            type.systemDefined
              ? "One of the four original documents that gates account registration (REG-02). Only super admins see this control."
              : "Healers must accept it before they can finish signing up."
          }
          checked={type.mandatory}
          disabled={toggleMandatory.isPending}
          onCheckedChange={(value) => toggleMandatory.mutate({ id: type.id, value })}
        />
        <Button intent="danger-soft" onClick={() => setConfirm(true)}>
          Deactivate
        </Button>
      </Inline>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Deactivate this consent form?"
        description={`"${type.label}" will disappear from the default list and can no longer accept a new published version. Its published versions and healers' recorded acceptances are kept, and you can reactivate it any time via "Show inactive".`}
        confirmLabel="Confirm Deactivate"
        cancelLabel="Keep Active"
        destructive
        loading={toggleActive.isPending}
        onConfirm={() => toggleActive.mutate({ id: type.id, value: false }, { onSuccess: onDeactivated, onSettled: () => setConfirm(false) })}
      />
    </Card>
  );
}

function typeSubtitle(type: ConsentTypeResponse, entry: PolicyVersionResponse | undefined) {
  const version = entry ? `Version ${entry.policyVersion}` : "Not published";
  if (!type.active) return `${version} · Inactive`;
  return type.systemDefined ? version : `${version} · ${type.mandatory ? "Mandatory" : "Optional"}`;
}

/** Revamped Legal documents: the consent forms on the left, the open one's published text on the right. */
export default function LegalDocumentsScreen() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPADM";
  const can = useCan();
  const canCreate = can("LEGAL_DOCUMENTS", "CREATE");
  const canUpdate = can("LEGAL_DOCUMENTS", "UPDATE");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [showAddType, setShowAddType] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const typesQuery = useConsentTypes(showInactive);
  const versionsQuery = useActivePolicyVersions();
  const types = typesQuery.data ?? [];
  const isLoading = typesQuery.isLoading || versionsQuery.isLoading;
  const isError = typesQuery.isError || versionsQuery.isError;
  const activeKey = selectedKey ?? types[0]?.key ?? null;
  const activeType = types.find((t) => t.key === activeKey) ?? null;
  const entryFor = (key: string) => versionsQuery.data?.find((d) => d.consentType === key);
  const entry = activeKey ? entryFor(activeKey) : undefined;

  const open = (key: string) => {
    setSelectedKey(key);
    setDetailOpen(true);
  };

  const list = (
    <Stack gap="xs">
      <Inline justify="between" gap="xs" className="px-3 pt-2">
        <Text as="span" size="sm" weight="semibold" tone="muted">
          Consent forms
        </Text>
        <Inline gap="xs">
          <Text as="span" size="xs" tone="muted">
            Show inactive
          </Text>
          <Toggle label="Show inactive" checked={showInactive} onCheckedChange={setShowInactive} />
        </Inline>
      </Inline>
      <List label="Consent forms">
        {types.map((t) => (
          <ListRow
            key={t.key}
            selected={t.key === activeKey}
            leading={<IconTile icon={<FileText />} tone={t.active ? "brand" : "neutral"} size="sm" />}
            title={t.label}
            subtitle={typeSubtitle(t, entryFor(t.key))}
            onSelect={() => open(t.key)}
          />
        ))}
      </List>
    </Stack>
  );

  const detail = activeType && (
    <Stack gap="md" className="p-5 sm:p-6">
      <Button intent="ghost" size="sm" icon={<ArrowLeft />} className="self-start md:hidden" onClick={() => setDetailOpen(false)}>
        All consent forms
      </Button>
      <Inline justify="between" align="start" gap="md">
        <Stack gap="2xs" className="min-w-0 flex-1 basis-60">
          <Heading level={2}>{activeType.label}</Heading>
          <Text size="sm" tone="muted">
            {entry ? `Published version ${entry.policyVersion} · ${shortDate(entry.effectiveDate)} by ${entry.publisherName ?? "Unknown"}` : "No version published yet"}
          </Text>
        </Stack>
        <Inline gap="xs">
          {entry && <StatusPill tone="success">Version {entry.policyVersion} active</StatusPill>}
          {activeType.active && canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setShowPublish(true)}>
              Publish new version
            </Button>
          )}
        </Inline>
      </Inline>
      {canUpdate && <TypeControls type={activeType} isSuperAdmin={isSuperAdmin} onDeactivated={() => !showInactive && setSelectedKey(null)} />}
      {entry?.content ? (
        <DocumentText label={`${activeType.label}, version ${entry.policyVersion}`} maxHeight="lg">
          {entry.content}
        </DocumentText>
      ) : (
        <EmptyState icon={<ScrollText />} title="Nothing published yet" description="This document type has no active version. Publish one to make it available." />
      )}
    </Stack>
  );

  return (
    <Page>
      <PageHeader
        title="Legal documents"
        description="Publish and manage versioned policy content for every consent form in the registry."
        actions={
          canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setShowAddType(true)}>
              Add consent form
            </Button>
          )
        }
      />
      {isError ? (
        <Banner tone="danger" title="Failed to load active versions.">
          Check your connection and reload the page.
        </Banner>
      ) : isLoading ? (
        <Grid columns={2} gap="lg" aria-busy="true" data-testid="legal-docs-skeleton" className="md:grid-cols-[300px_1fr]">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </Grid>
      ) : types.length === 0 ? (
        <EmptyState icon={<ScrollText />} title="No consent forms" description="Add a consent form to start publishing documents." />
      ) : (
        <MasterDetail listLabel="Consent forms" showDetail={detailOpen} list={list} detail={detail} />
      )}

      {showPublish && activeType?.active && <PublishSheet type={activeType} onClose={() => setShowPublish(false)} />}
      {showAddType && <AddTypeSheet onClose={() => setShowAddType(false)} onCreated={open} />}
    </Page>
  );
}
