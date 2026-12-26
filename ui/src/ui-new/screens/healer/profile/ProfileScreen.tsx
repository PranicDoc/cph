import { Lock, Pencil, User } from "lucide-react";
import { AutoRenewCard } from "@/components/AutoRenewCard";
import { DeleteMyAccount } from "@/components/DeleteMyAccount";
import { useCaseReviewEnabled } from "@/hooks/useCaseReviewEnabled";
import { useCreditAccount } from "@/hooks/useCreditAccount";
import { AUTO_SUBMIT_LABEL, AUTO_SUBMIT_NOTE, GOOGLE_EMAIL_CHANGE_NOTE, NO_INSTRUCTOR_LINE } from "@/hooks/useHealerProfile";
import { RevampToggle } from "@/revamp";
import { CertificationCard } from "@/ui-new/components/Certification";
import { CreditHistoryCard } from "@/ui-new/components/CreditHistoryCard";
import { planEndLine } from "@/ui-new/lib/planEnd";
import { planTimeLeft } from "@/ui-new/screens/shell/shellFacts";
import { ReleaseEmailsCard } from "./ReleaseEmailsCard";
import { ToursCard } from "./ToursCard";
import type { ProfilePageState } from "@/ui-new/pages/NewProfile";
import {
  Banner,
  Button,
  Card,
  Form,
  GoogleIcon,
  Grid,
  Heading,
  IconTile,
  Inline,
  KeyValueList,
  Numeral,
  Page,
  PageHeader,
  ProgressMeter,
  Skeleton,
  Stack,
  StatusPill,
  Surface,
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
      actions={
        !page.editing && (
          <Button intent="secondary" size="sm" icon={<Pencil />} aria-label="Edit personal information" onClick={page.enterEdit} disabled={page.isLoading}>
            Edit
          </Button>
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
          columns={2}
          items={[
            { label: "Full name", value: page.displayName || "—" },
            { label: "Email", value: page.displayEmail || "—" },
            { label: "Phone", value: page.displayPhone || "—" },
          ]}
        />
      )}
    </Card>
  );
}

function Password({ page }: { page: ProfilePageState }) {
  const label = page.hasPassword ? "Change password" : "Set password";
  return (
    <Card title={label}>
      <Text size="sm" tone="muted">
        {page.hasPassword ? "Use at least 8 characters." : "You sign in with Google. Set a password to sign in with email too."}
      </Text>
      {!page.pwEditing && (
        <Inline>
          <Button intent="secondary" icon={<Lock />} onClick={() => page.setPwEditing(true)} disabled={page.isLoading}>
            {label}
          </Button>
        </Inline>
      )}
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
  const { periodLeft } = planTimeLeft(account?.plan_expires_at, account?.plan_cycle);
  return (
    <Card title="Plan and billing" actions={account?.plan_tier && <Tag tone="brand">{account.plan_tier.toUpperCase()}</Tag>}>
      {isLoading ? (
        <Rows count={2} />
      ) : (
        <Stack gap="sm" align="start">
          <Inline gap="xs" align="baseline">
            <Numeral className="text-3xl font-semibold">{credits ?? "—"}</Numeral>
            <Text as="span" tone="muted">
              credits left
            </Text>
          </Inline>
          {periodLeft != null && <ProgressMeter label="Plan period left" value={Math.round(periodLeft * 100)} max={100} />}
          <Text size="sm" tone="muted">
            {planEndLine(account?.plan_expires_at)}
          </Text>
          <Button intent="primary" onClick={page.openUpgrade}>
            Upgrade plan
          </Button>
        </Stack>
      )}
    </Card>
  );
}

/** "ADVANCED" as "Advanced", for the level the server sends in capitals. */
const levelLabel = (level?: string | null) => (level ? level.charAt(0).toUpperCase() + level.slice(1).toLowerCase().replace(/_/g, " ") : "");

function AccountDetails({ page }: { page: ProfilePageState }) {
  return (
    <Card title="Account details" actions={<StatusPill tone="neutral">Read only</StatusPill>}>
      {page.isLoading ? <Rows count={1} /> : <KeyValueList columns={1} items={[{ label: "Healing level", value: levelLabel(page.displayLevel) || "—" }]} />}
    </Card>
  );
}

/** Who is signed in, as a banner across the page. A person icon stands in for a photo. */
function Identity({ page }: { page: ProfilePageState }) {
  const line = ["Healer", levelLabel(page.displayLevel)].filter(Boolean).join(" · ");
  return (
    <Surface material="hero" padding="lg">
      <Inline gap="md" wrap={false}>
        <IconTile icon={<User />} tone="brand" size="lg" />
        <Stack gap="2xs" className="min-w-0">
          {page.isLoading ? (
            <Skeleton className="h-7 w-48 rounded-lg" />
          ) : (
            <Heading level={2} size="lg" className="truncate !text-[22px]">
              {page.displayName || "Your profile"}
            </Heading>
          )}
          <Text size="sm" tone="muted">
            {line}
          </Text>
        </Stack>
      </Inline>
    </Surface>
  );
}

function GoogleAccount({ page }: { page: ProfilePageState }) {
  return (
    <Card
      title="Google account"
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

/** The healer's profile: who they are, their details and plan, sign-in, then preferences and the switch for the new look. */
export default function ProfileScreen({ page }: { page: ProfilePageState }) {
  const caseReviewEnabled = useCaseReviewEnabled();
  return (
    <Page width="wide">
      <PageHeader title="Profile" description="Your details and plan." />
      <Identity page={page} />
      {/* One column on phones, in the mockup's order; two columns from lg, details left and plan right. */}
      <Grid gap="md" className="grid-cols-1 items-start lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <TourTarget id="profile-details" className="lg:col-start-1 lg:row-start-1 max-lg:order-2">
          <PersonalDetails page={page} />
        </TourTarget>
        <Stack gap="md" className="lg:col-start-2 lg:row-start-1 max-lg:order-1">
          <CertificationCard />
          <TourTarget id="profile-plan">
            <Plan page={page} />
          </TourTarget>
        </Stack>
        <Stack gap="md" className="lg:col-start-1 lg:row-start-2 max-lg:order-3">
          <Password page={page} />
          <AccountDetails page={page} />
        </Stack>
        <Stack gap="md" className="lg:col-start-2 lg:row-start-2 max-lg:order-4">
          <GoogleAccount page={page} />
          <AutoRenewCard className="surface card" />
        </Stack>
      </Grid>
      <Grid columns={2} gap="md" className="items-start">
        <Stack gap="md">
          <TourTarget id="revamp-toggle">
            <RevampToggle />
          </TourTarget>
          {caseReviewEnabled && <CaseReview page={page} />}
          <ReleaseEmailsCard />
          <TourTarget id="profile-tours">
            <ToursCard />
          </TourTarget>
        </Stack>
        <CreditHistoryCard />
      </Grid>
      <DeleteMyAccount name={page.displayName} email={page.displayEmail} />
    </Page>
  );
}
