import { Mail, Send, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useAdminHealers, useSetHealerActive, type AdminHealer } from "@/hooks/admin/useAdminHealers";
import { useAdminInvites, useCreateInvite, useResendInvite, useRevokeInvite, type AdminInvite } from "@/hooks/admin/useAdminInvites";
import { useCan } from "@/hooks/useMyPermissions";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Form,
  Inline,
  Page,
  PageHeader,
  Pagination,
  PersonAvatar,
  ResponsiveTable,
  Section,
  SegmentedControl,
  Stack,
  StatusPill,
  Tag,
  Text,
  TextField,
  type TableColumn,
  type Tone,
} from "@/ui-new/ds";
import { shortDate } from "@/ui-new/lib/format";

type Filter = "ALL" | "PENDING" | "ACCEPTED" | "EXPIRED";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "EXPIRED", label: "Expired" },
];
const STATUS_TONE: Record<AdminInvite["status"], Tone> = { PENDING: "warning", ACCEPTED: "success", EXPIRED: "neutral", REVOKED: "neutral" };
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const PAGE_SIZE = 20;

const inviteColumns: TableColumn<AdminInvite>[] = [
  { id: "email", header: "Email", phone: "title", sortValue: (i) => i.email, cell: (i) => <Text as="span" weight="medium" truncate>{i.email}</Text> },
  { id: "role", header: "Role", phone: "subtitle", cell: (i) => <Tag tone="neutral">{i.role}</Tag> },
  { id: "sent", header: "Sent", sortValue: (i) => i.createdAt, cell: (i) => <Text as="span" size="sm" numeric>{shortDate(i.createdAt)}</Text> },
  {
    id: "expires",
    header: "Expires",
    sortValue: (i) => i.expiresAt,
    cell: (i) => <Text as="span" size="sm" tone="muted" numeric>{i.status === "ACCEPTED" ? "—" : shortDate(i.expiresAt)}</Text>,
  },
  { id: "status", header: "Status", phone: "trailing", cell: (i) => <StatusPill tone={STATUS_TONE[i.status]}>{titleCase(i.status)}</StatusPill> },
];

function InviteForm() {
  const createInvite = useCreateInvite();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const submit = () => {
    const value = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(value)) return setError("Enter an email address, such as healer@example.com.");
    setError(undefined);
    createInvite.mutate({ email: value }, { onSuccess: () => setEmail("") });
  };
  return (
    <Card icon={<UserPlus />} title="Send a new invite" description="They get a secure link by email to set up their account.">
      <Form onSubmit={submit}>
        <Inline align="start" gap="sm">
          <TextField
            label="Email address"
            hideLabel
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="healer@example.com"
            leadingIcon={<Mail />}
            fieldClassName="min-w-0 flex-1 basis-64"
            value={email}
            error={error}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button intent="primary" type="submit" icon={<Send />} loading={createInvite.isPending} className="max-sm:w-full">
            Send invite
          </Button>
        </Inline>
      </Form>
    </Card>
  );
}

function HealersSection({ currentUserId, canSetActive }: { currentUserId?: string; canSetActive: boolean }) {
  const { data, isLoading, isError, refetch } = useAdminHealers(true);
  const setActive = useSetHealerActive();
  const columns: TableColumn<AdminHealer>[] = [
    {
      id: "name",
      header: "Name",
      phone: "title",
      sortValue: (h) => h.fullName,
      cell: (h) => (
        <Inline gap="sm" wrap={false} className="min-w-0">
          <PersonAvatar name={h.fullName} size="sm" />
          <Text as="span" weight="medium" truncate>{h.fullName}</Text>
        </Inline>
      ),
    },
    { id: "email", header: "Email", phone: "subtitle", sortValue: (h) => h.email, cell: (h) => <Text as="span" size="sm" tone="muted" truncate>{h.email}</Text> },
    { id: "role", header: "Role", cell: (h) => <Tag tone="neutral">{h.role}</Tag> },
    {
      id: "status",
      header: "Status",
      phone: "trailing",
      sortValue: (h) => (h.active ? 0 : 1),
      cell: (h) => <StatusPill tone={h.active ? "success" : "neutral"}>{h.active ? "Active" : "Inactive"}</StatusPill>,
    },
  ];
  return (
    <Section id="healers" title="Healers" description="Activate or deactivate existing accounts.">
      <ResponsiveTable
        label="Healers"
        columns={columns}
        rows={data ?? []}
        rowKey={(h) => h.id}
        loading={isLoading}
        error={isError ? "Something went wrong while loading healers." : undefined}
        onRetry={() => refetch()}
        empty={<EmptyState compact icon={<Users />} title="No healers yet" description="Healers appear here once they accept an invite." />}
        rowActions={(h) =>
          h.id === currentUserId ? (
            <Text as="span" size="sm" tone="muted">You</Text>
          ) : (
            canSetActive && (
              <Button
                intent={h.active ? "ghost" : "secondary"}
                size="sm"
                disabled={setActive.isPending}
                aria-label={`${h.active ? "Deactivate" : "Activate"} ${h.fullName}`}
                onClick={() => setActive.mutate({ id: h.id, active: !h.active })}
              >
                {h.active ? "Deactivate" : "Activate"}
              </Button>
            )
          )
        }
      />
    </Section>
  );
}

/** Revamped healer invites: send, resend and revoke invites, and switch healer accounts on or off. */
export default function HealerRegistrationScreen() {
  const { user } = useAuth();
  const can = useCan();
  const canInvite = can("HEALER_REG", "CREATE");
  const canManageInvites = can("HEALER_REG", "UPDATE");
  const canSeeHealers = can("ACCOUNTS", "READ");
  const canSetHealerActive = can("ACCOUNTS", "UPDATE");
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<Filter>("ALL");
  const { data, isLoading, isError, refetch } = useAdminInvites(page, PAGE_SIZE);
  const resendInvite = useResendInvite();
  const revokeInvite = useRevokeInvite();
  const [revokeTarget, setRevokeTarget] = useState<AdminInvite | null>(null);

  const all = data?.content ?? [];
  const invites = all.filter((i) => filter === "ALL" || i.status === filter);
  const nothingSent = Boolean(data) && all.length === 0 && page === 0;

  return (
    <Page>
      <PageHeader title="Healer invites" description="Invite healers or staff by email. They get a secure link to set up their account." />
      {canInvite && <InviteForm />}

      <Section
        id="invites"
        title="Invites"
        actions={<SegmentedControl label="Invite status" size="sm" value={filter} onChange={setFilter} segments={FILTERS} />}
      >
        <Stack gap="sm">
          <ResponsiveTable
            label="Invites"
            columns={inviteColumns}
            rows={invites}
            rowKey={(i) => i.id}
            loading={isLoading}
            error={isError ? "Something went wrong while loading your invite list. Please try again in a moment." : undefined}
            onRetry={() => refetch()}
            empty={
              nothingSent ? (
                <EmptyState
                  icon={<Send />}
                  title="No invites sent yet"
                  description="Invite a healer or staff member by email to get started. They'll receive a secure link to set up their account."
                />
              ) : (
                <EmptyState compact icon={<Mail />} title={`No ${filter.toLowerCase()} invites on this page.`} />
              )
            }
            rowActions={(i) =>
              canManageInvites &&
              (i.status === "PENDING" || i.status === "EXPIRED") && (
                <Inline gap="2xs" wrap={false}>
                  <Button
                    intent="ghost"
                    size="sm"
                    disabled={resendInvite.isPending}
                    aria-label={`Resend invite to ${i.email}`}
                    onClick={() => resendInvite.mutate({ id: i.id, email: i.email })}
                  >
                    Resend
                  </Button>
                  <Button intent="danger-soft" size="sm" aria-label={`Revoke invite to ${i.email}`} onClick={() => setRevokeTarget(i)}>
                    Revoke
                  </Button>
                </Inline>
              )
            }
          />
          {data && <Pagination label="Invite pages" page={page} pageSize={data.size || PAGE_SIZE} total={data.totalElements} onPageChange={setPage} />}
        </Stack>
      </Section>

      {canSeeHealers && <HealersSection currentUserId={user?.id} canSetActive={canSetHealerActive} />}

      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke invite?"
        description={revokeTarget ? `The invite sent to ${revokeTarget.email} will stop working immediately.` : undefined}
        confirmLabel="Confirm Revoke"
        cancelLabel="Keep Invite"
        destructive
        loading={revokeInvite.isPending}
        onConfirm={() => {
          if (revokeTarget) revokeInvite.mutate(revokeTarget.id, { onSettled: () => setRevokeTarget(null) });
        }}
      />
    </Page>
  );
}
