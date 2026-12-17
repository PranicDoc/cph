import { Activity, KeyRound, Mail, Pencil, Phone, User, Wallet } from "lucide-react";
import { AutoRenewCard } from "@/components/AutoRenewCard";
import { DeleteMyAccount } from "@/components/DeleteMyAccount";
import { useCaseReviewEnabled } from "@/hooks/useCaseReviewEnabled";
import { useCreditAccount } from "@/hooks/useCreditAccount";
import { AUTO_SUBMIT_LABEL, AUTO_SUBMIT_NOTE, GOOGLE_EMAIL_CHANGE_NOTE, NO_INSTRUCTOR_LINE } from "@/hooks/useHealerProfile";
import { RevampToggle } from "@/revamp";
import { CreditHistoryCard } from "@/ui-new/components/CreditHistoryCard";
import { planEndLine } from "@/ui-new/lib/planEnd";
import { ToursCard } from "./ToursCard";
import type { ProfilePageState } from "@/ui-new/pages/NewProfile";
import {
  Banner,
  Button,
  Card,
  Form,
  GoogleIcon,
  Grid,
  IconButton,
  IconTile,
  Inline,
  KeyValueList,
  Numeral,
  Page,
  PageHeader,
  PersonAvatar,
  Skeleton,
  Stack,
  StatusPill,
  SwitchRow,
  Tag,
  Text,
  TextField,
  TourTarget,
} from "@/ui-new/ds";

function Rows({ count }: { count: number }) {
  return (
    <Stack gap="sm">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full rounded-xl" />
      ))}
    </Stack>
  );
}

function PersonalDetails({ page }: { page: ProfilePageState }) {
  return (
    <Card
      title="Personal information"
      icon={<User />}
      actions={
        !page.editing && (
          <IconButton label="Edit personal information" icon={<Pencil />} onClick={page.enterEdit} disabled={page.isLoading} />
        )
      }
    >
      {page.isLoading ? (
        <Rows count={3} />
      ) : page.editing ? (
        <Form onSubmit={page.saveEdit} aria-label="Personal information">
          <TextField
            label="Full name"
            required
            autoComplete="name"
            help={page.nameCostLine}
            value={page.draft.fullName}
            onChange={(e) => page.setDraft((d) => ({ ...d, fullName: e.target.value }))}
          />
          <TextField
            label="Email"
            type="email"
            required
            autoComplete="email"
            value={page.draft.email}
            onChange={(e) => page.setDraft((d) => ({ ...d, email: e.target.value }))}
          />
          {page.emailChanged &&
            (page.hasPassword ? (
              <TextField
                label="Current password"
                type="password"
                autoComplete="current-password"
                help="Needed to change your email."
                value={page.draft.currentPassword}
                onChange={(e) => page.setDraft((d) => ({ ...d, currentPassword: e.target.value }))}
              />
            ) : (
              <Banner tone="warning">{GOOGLE_EMAIL_CHANGE_NOTE}</Banner>
            ))}
          <TextField
            label="Phone"
            type="tel"
            autoComplete="tel"
            placeholder="Optional"
            value={page.draft.phone}
            onChange={(e) => page.setDraft((d) => ({ ...d, phone: e.target.value }))}
          />
          <Inline justify="end" gap="xs">
            <Button intent="ghost" onClick={page.cancelEdit} disabled={page.savingProfile}>
              Cancel
            </Button>
            <Button type="submit" loading={page.savingProfile}>
              Save changes
            </Button>
          </Inline>
        </Form>
      ) : (
        <KeyValueList
          columns={1}
          items={[
            { label: "Full name", value: page.displayName || "—" },
            {
              label: "Email",
              value: (
                <Inline gap="xs">
                  <Mail className="size-3.5 text-[var(--color-text-light)]" aria-hidden="true" />
                  {page.displayEmail || "—"}
                </Inline>
              ),
            },
            {
              label: "Phone",
              value: (
                <Inline gap="xs">
                  <Phone className="size-3.5 text-[var(--color-text-light)]" aria-hidden="true" />
                  {page.displayPhone || "—"}
                </Inline>
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

function Password({ page }: { page: ProfilePageState }) {
  const label = page.hasPassword ? "Change password" : "Set password";
  return (
    <Card
      title="Password"
      icon={<KeyRound />}
      description={page.hasPassword ? "Use at least 8 characters." : "You sign in with Google. Set a password to sign in with email too."}
      actions={
        !page.pwEditing && (
          <Button intent="secondary" size="sm" onClick={() => page.setPwEditing(true)} disabled={page.isLoading}>
            {label}
          </Button>
        )
      }
    >
      {page.pwEditing && (
        <Form onSubmit={page.savePw} aria-label={label}>
          {page.hasPassword && (
            <TextField
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={page.pwDraft.current}
              onChange={(e) => page.setPwDraft((d) => ({ ...d, current: e.target.value }))}
            />
          )}
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            help="At least 8 characters."
            value={page.pwDraft.newPwd}
            onChange={(e) => page.setPwDraft((d) => ({ ...d, newPwd: e.target.value }))}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={page.pwDraft.confirm}
            onChange={(e) => page.setPwDraft((d) => ({ ...d, confirm: e.target.value }))}
          />
          <Inline justify="end" gap="xs">
            <Button intent="ghost" onClick={page.cancelPwEdit} disabled={page.savingPw}>
              Cancel
            </Button>
            <Button type="submit" loading={page.savingPw}>
              {label}
            </Button>
          </Inline>
        </Form>
      )}
    </Card>
  );
}

function Plan({ page }: { page: ProfilePageState }) {
  const { data: account, isLoading } = useCreditAccount();
  const credits = account ? account.free_balance + account.paid_balance : null;
  return (
    <Card
      title="Plan and credits"
      icon={<Wallet />}
      actions={account?.plan_tier && <Tag tone="brand">{account.plan_tier.toUpperCase()}</Tag>}
      footer={<Button intent="primary" onClick={page.openUpgrade}>Upgrade plan</Button>}
    >
      {isLoading ? (
        <Rows count={2} />
      ) : (
        <Stack gap="2xs">
          <Inline gap="xs" align="baseline">
            <Numeral className="text-3xl font-semibold">{credits ?? "—"}</Numeral>
            <Text as="span" tone="muted">
              credits left
            </Text>
          </Inline>
          <Text size="sm" tone="muted">
            {planEndLine(account?.plan_expires_at)}
          </Text>
        </Stack>
      )}
    </Card>
  );
}

function GoogleAccount({ page }: { page: ProfilePageState }) {
  return (
    <Card
      title="Google account"
      icon={<GoogleIcon className="size-4" />}
      actions={
        !page.isLoading &&
        (page.hasGoogleLinked ? <StatusPill tone="success">Connected</StatusPill> : <StatusPill tone="neutral">Not linked</StatusPill>)
      }
    >
      {page.isLoading ? (
        <Rows count={1} />
      ) : page.hasGoogleLinked ? (
        <Stack gap="sm" align="start">
          <Text size="sm" tone="muted">
            Signed in with {page.displayEmail}
          </Text>
          <Button intent="danger-soft" size="sm" onClick={page.askUnlinkGoogle} disabled={!page.hasPassword}>
            Unlink Google account
          </Button>
          {!page.hasPassword && (
            <Text size="sm" tone="danger">
              Set a password first, so you can still sign in.
            </Text>
          )}
        </Stack>
      ) : (
        <Stack gap="sm" align="start">
          <Text size="sm" tone="muted">
            Link your Google account for faster sign-in.
          </Text>
          <Button intent="secondary" size="sm" icon={<GoogleIcon className="size-4" />} onClick={page.linkGoogle} loading={page.linkingGoogle}>
            Link Google account
          </Button>
        </Stack>
      )}
    </Card>
  );
}

function CaseReview({ page }: { page: ProfilePageState }) {
  return (
    <Card title="Case review">
      <SwitchRow
        label={AUTO_SUBMIT_LABEL}
        description={AUTO_SUBMIT_NOTE}
        checked={page.autoSubmitForReview}
        onCheckedChange={page.setAutoSubmitForReview}
        disabled={page.isLoading || page.savingReviewPref}
      />
      {page.noInstructorLinked && (
        <Text size="sm" tone="muted">
          {NO_INSTRUCTOR_LINE}
        </Text>
      )}
    </Card>
  );
}

/** The healer's profile: details, sign-in, plan and preferences, plus the switch for the new look. */
export default function ProfileScreen({ page }: { page: ProfilePageState }) {
  const caseReviewEnabled = useCaseReviewEnabled();
  return (
    <Page width="default">
      <PageHeader
        eyebrow="Account"
        title={
          <Inline as="span" gap="sm" wrap={false}>
            <PersonAvatar name={page.displayName || "?"} size="lg" />
            {page.displayName || "Profile"}
          </Inline>
        }
        description="Your details, sign-in and plan."
        meta={
          page.displayLevel && (
            <Inline gap="xs">
              <IconTile icon={<Activity />} tone="brand" size="sm" />
              <Text as="span" size="sm" tone="muted">
                Healing level: {page.displayLevel}
              </Text>
            </Inline>
          )
        }
      />
      <TourTarget id="revamp-toggle">
        <RevampToggle />
      </TourTarget>
      <Grid columns={2} gap="md" className="items-start">
        <Stack gap="md">
          <TourTarget id="profile-details">
            <PersonalDetails page={page} />
          </TourTarget>
          <Password page={page} />
          <GoogleAccount page={page} />
        </Stack>
        <Stack gap="md">
          <TourTarget id="profile-plan">
            <Plan page={page} />
          </TourTarget>
          <AutoRenewCard className="surface card" />
          <CreditHistoryCard />
          {caseReviewEnabled && <CaseReview page={page} />}
          <TourTarget id="profile-tours">
            <ToursCard />
          </TourTarget>
        </Stack>
      </Grid>
      <DeleteMyAccount name={page.displayName} email={page.displayEmail} />
    </Page>
  );
}
