import { Award, ChevronDown, ChevronRight, Minus, Plus } from "lucide-react";
import { format, parseISO } from "date-fns";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import {
  CERTIFICATION_TYPES,
  certificationAnswer,
  rememberAnswer,
  summarise,
  useCertification,
  useCertificationCases,
  useSaveCertificationTarget,
  type CertificationLevel,
  type CertificationOverview,
  type CertificationTarget,
} from "@/hooks/useCertification";
import { hasAnsweredLanguage, subscribeLanguageAnswered } from "@/i18n/storage";
import { cn } from "@/lib/utils";
import {
  Banner,
  Button,
  Card,
  hlButton,
  IconButton,
  IconTile,
  Inline,
  List,
  ListRow,
  Numeral,
  ProgressMeter,
  ResponsiveSheet,
  Skeleton,
  Stack,
  StatusPill,
  Tag,
  Text,
  TextField,
} from "@/ui-new/ds";

const GREEN_BAR = "[&>div]:bg-[var(--color-success)]";

/** The usual number of cases per certification. No split is published for CPP, so the healer enters it. */
const LEVELS: { level: CertificationLevel; title: string; note: string; cases: Pick<CertificationTarget, "basic" | "advanced" | "psychotherapy"> }[] = [
  { level: "ACPH", title: "ACPH", note: "Associate Certified Pranic Healer · 25 cases", cases: { basic: 10, advanced: 10, psychotherapy: 5 } },
  { level: "CPH", title: "CPH", note: "Certified Pranic Healer · 50 cases", cases: { basic: 0, advanced: 40, psychotherapy: 10 } },
  { level: "CPP", title: "CPP", note: "Certified Pranic Psychotherapist", cases: { basic: 0, advanced: 0, psychotherapy: 0 } },
  { level: "NONE", title: "None right now", note: "You can set one later in Profile", cases: { basic: 0, advanced: 0, psychotherapy: 0 } },
];

const extraText = (extra: number) => (extra > 0 ? ` · ${extra} extra` : "");

/** Picks the certification and how many cases of each type it takes. */
function TargetSheet({ target, open, onClose, closeLabel }: { target: CertificationTarget | null; open: boolean; onClose: () => void; closeLabel: string }) {
  const [draft, setDraft] = useState<CertificationTarget>(target ?? { level: "ACPH", ...LEVELS[0].cases, countFrom: null });
  const save = useSaveCertificationTarget();
  const total = draft.basic + draft.advanced + draft.psychotherapy;
  const set = (key: "basic" | "advanced" | "psychotherapy", value: number) =>
    setDraft((d) => ({ ...d, [key]: Math.min(999, Math.max(0, value || 0)) }));

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Which certification are you working towards?"
      description="We count your closed and continued cases towards it. You can change this in Profile."
      footer={
        <>
          <Button intent="ghost" onClick={onClose}>{closeLabel}</Button>
          <Button intent="primary" loading={save.isPending} disabled={draft.level !== "NONE" && total === 0} onClick={() => save.mutate(draft, { onSuccess: onClose })}>
            Save
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Certification" className="flex flex-col gap-2">
        {LEVELS.map(({ level, title, note, cases }) => (
          <label
            key={level}
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2 ring-1 ring-inset has-focus-visible:ring-2",
              draft.level === level ? "bg-[var(--hl-primary-soft)] ring-[var(--color-primary)]" : "bg-[var(--hl-field)] ring-[var(--hl-hair-strong)]"
            )}
          >
            <input
              type="radio"
              name="certification-level"
              className="size-[18px] shrink-0 accent-[var(--color-primary)]"
              checked={draft.level === level}
              onChange={() => setDraft((d) => ({ ...d, level, ...cases }))}
            />
            <Stack gap="none">
              <Text as="span" weight="semibold">{title}</Text>
              <Text as="span" size="sm" tone="muted">{note}</Text>
            </Stack>
          </label>
        ))}
      </div>
      {draft.level !== "NONE" && (
        <Stack gap="xs">
          <Inline justify="between">
            <Text weight="semibold">Cases to complete</Text>
            <Text as="span" weight="semibold" numeric>{total} in total</Text>
          </Inline>
          {CERTIFICATION_TYPES.map(({ key, label }) => (
            <Inline key={key} gap="xs" wrap={false}>
              <Text as="span" className="flex-1">{label}</Text>
              <IconButton intent="secondary" tooltip={false} icon={<Minus />} label={`One fewer ${label} case`} onClick={() => set(key, draft[key] - 1)} />
              <TextField
                label={`${label} cases`}
                hideLabel
                inputMode="numeric"
                className="text-center font-semibold tabular-nums"
                fieldClassName="w-16"
                value={draft[key]}
                onChange={(e) => set(key, parseInt(e.target.value, 10))}
              />
              <IconButton intent="secondary" tooltip={false} icon={<Plus />} label={`One more ${label} case`} onClick={() => set(key, draft[key] + 1)} />
            </Inline>
          ))}
          <Text size="sm" tone="muted">
            {draft.level === "CPP" ? "Enter the numbers your foundation gave you." : "These are the usual numbers. Change them if your foundation asks for different ones."}
          </Text>
          <TextField
            type="date"
            label="Count cases closed from"
            labelAside="Optional"
            value={draft.countFrom ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, countFrom: e.target.value || null }))}
          />
        </Stack>
      )}
    </ResponsiveSheet>
  );
}

const FEW = 3;
const ALL = 100;

/** The patients behind one count: the newest few, then all of them. Each opens its case. */
function CountedCases({ type, label }: { type: string; label: string }) {
  const navigate = useNavigate();
  const [size, setSize] = useState(FEW);
  const { data, isLoading, isError } = useCertificationCases(type, size);
  if (isLoading) return <Skeleton className="h-14 w-full rounded-xl" />;
  if (isError) return <Text size="sm" tone="danger">The cases didn't load. Close this and try again.</Text>;
  const cases = data?.content ?? [];
  if (cases.length === 0) return <Text size="sm" tone="muted">No closed or continued cases yet.</Text>;
  return (
    <div className="rounded-xl bg-[var(--hl-field)]">
      <List label={label}>
        {cases.map((c) => (
          <ListRow
            key={c.caseId}
            title={`${c.patientFirstName} ${c.patientLastName}`.trim()}
            subtitle={c.protocolName}
            trailing={c.closureDate && <Text as="span" size="sm" tone="muted" numeric>{format(parseISO(c.closureDate), "d MMM yyyy")}</Text>}
            onSelect={() => navigate(`/cases/${c.caseId}/summary`)}
          />
        ))}
      </List>
      {(data?.totalElements ?? 0) > cases.length && size === FEW && (
        <Button intent="link" className="mx-4 my-3" onClick={() => setSize(ALL)}>See all {data?.totalElements} cases</Button>
      )}
    </div>
  );
}

/** Progress per type, what is over the target, and the patients counted. */
function TrackerSheet({ target, progress, open, onClose, onEdit }: { target: CertificationTarget; progress: CertificationOverview["progress"]; open: boolean; onClose: () => void; onEdit: () => void }) {
  const { rows, done, goal, left, extra, reached, unsorted } = summarise(target, progress);
  const [shown, setShown] = useState<string | null>(rows.find((row) => row.done < row.goal)?.type ?? null);
  const [showUnsorted, setShowUnsorted] = useState(false);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={reached ? `${target.level} target reached` : `${target.level} certification`}
      description={reached ? `${done} of ${goal} cases${extra > 0 ? `, and ${extra} extra` : ""}` : `${done} of ${goal} cases closed, ${left} to go`}
      footer={
        <>
          <Button onClick={onEdit}>{reached ? "Set next target" : "Edit target"}</Button>
          <Button intent="primary" onClick={onClose}>Done</Button>
        </>
      }
    >
      <ProgressMeter label="All cases" value={done} max={goal} className={cn("h-2.5 shrink-0", reached && GREEN_BAR)} />
      {rows.map((row) => {
        const open = shown === row.type;
        const toGo = row.goal - row.done;
        return (
          <Stack key={row.type} gap="xs" className="shrink-0 border-b border-[var(--hl-hair)] pb-3">
            <button type="button" aria-expanded={open} onClick={() => setShown(open ? null : row.type)} className="flex min-h-11 w-full items-center gap-2.5 text-left">
              <Text as="span" weight="semibold">{row.label}</Text>
              {row.extra > 0 && <StatusPill tone="success" dot={false}>+{row.extra} extra</StatusPill>}
              <Text as="span" weight="semibold" numeric className="ml-auto">{row.done} of {row.goal}</Text>
              <ChevronDown aria-hidden="true" className={cn("size-4 text-[var(--color-text-light)] transition-transform", open && "rotate-180")} />
            </button>
            <ProgressMeter label={`${row.label} cases`} value={row.done} max={row.goal} className={cn("h-2", toGo === 0 && GREEN_BAR)} />
            <Text size="sm" tone="muted">
              {toGo > 0 ? `${toGo} to go` : `${row.closed} closed`}
              {row.inProgress > 0 && `, ${row.inProgress} in progress`}
            </Text>
            {open && <CountedCases type={row.type} label={`${row.label} cases`} />}
          </Stack>
        );
      })}
      {unsorted > 0 && (
        <Banner tone="warning" className="shrink-0" actions={<Button size="sm" onClick={() => setShowUnsorted(!showUnsorted)}>{showUnsorted ? "Hide" : "Fix it"}</Button>}>
          {unsorted === 1 ? "1 closed case has no protocol book page, so it isn't counted." : `${unsorted} closed cases have no protocol book page, so they aren't counted.`}
        </Banner>
      )}
      {showUnsorted && <CountedCases type="UNSORTED" label="Cases that aren't counted" />}
      <Text size="sm" tone="muted">Extra cases never fill in for another type. Your foundation decides on the certificate.</Text>
    </ResponsiveSheet>
  );
}

/** The tracker popup and the target form behind it, for the strip and the Profile card. */
function useCertificationSheets(data: CertificationOverview | undefined) {
  const [sheet, setSheet] = useState<"tracker" | "target" | null>(null);
  const close = () => setSheet(null);
  const target = data?.target ?? null;
  const sheets = (
    <>
      {sheet === "tracker" && target && <TrackerSheet open target={target} progress={data?.progress ?? []} onClose={close} onEdit={() => setSheet("target")} />}
      {sheet === "target" && <TargetSheet open target={target} onClose={close} closeLabel="Cancel" />}
    </>
  );
  return { sheets, setSheet };
}

/** One line on the dashboard with the progress so far; opens the tracker. Not there without a target. */
export function CertificationStrip() {
  const { user } = useAuth();
  const answer = certificationAnswer(user?.id ?? "");
  const { data } = useCertification(answer !== "NONE" && answer !== "LATER");
  const { sheets, setSheet } = useCertificationSheets(data);
  if (!data?.target || data.target.level === "NONE") return null;
  const { done, goal, left, extra, reached } = summarise(data.target, data.progress);
  const status = reached ? <StatusPill tone="success" dot={false}>Target reached{extraText(extra)}</StatusPill> : <Text as="span" size="sm" tone="muted">{left} to go</Text>;
  return (
    <>
      <button
        type="button"
        onClick={() => setSheet("tracker")}
        aria-label={`${data.target.level} certification: ${done} of ${goal} cases. View tracker`}
        className="hl-surface flex w-full flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl px-4 py-3.5 text-left"
      >
        <IconTile icon={<Award />} />
        <Stack gap="none" className="max-sm:flex-1">
          <Text as="span" weight="semibold">{data.target.level} certification</Text>
          <Text as="span" size="sm" tone="muted" numeric>{done} of {goal} cases</Text>
        </Stack>
        <ProgressMeter label="Certification cases" value={done} max={goal} className={cn("h-2 max-sm:order-last sm:w-auto sm:flex-1", reached && GREEN_BAR)} />
        {status}
        <span className={cn(hlButton({ intent: "secondary" }), "max-sm:hidden")}>View tracker</span>
        <ChevronRight aria-hidden="true" className="size-4 text-[var(--color-text-light)] sm:hidden" />
      </button>
      {sheets}
    </>
  );
}

/** The certification on Profile, where it can also be set or changed at any time. */
export function CertificationCard() {
  const { data, isLoading, isError } = useCertification();
  const { sheets, setSheet } = useCertificationSheets(data);
  if (isError) return null;
  const target = data?.target;
  if (isLoading || !target || target.level === "NONE") {
    return (
      <Card title="Certification">
        {isLoading ? (
          <Skeleton className="h-16 w-full rounded-xl" />
        ) : (
          <Stack gap="sm" align="start">
            <Text size="sm" tone="muted">Set the certification you're working towards and your closed cases count towards it.</Text>
            <Button onClick={() => setSheet("target")}>Set target</Button>
          </Stack>
        )}
        {sheets}
      </Card>
    );
  }
  const { rows, done, goal, reached } = summarise(target, data?.progress ?? []);
  return (
    <Card title="Certification" actions={<Tag>{target.level}</Tag>}>
      <Inline gap="xs" align="baseline">
        <Numeral className="text-3xl font-semibold">{done}</Numeral>
        <Text as="span" tone="muted">of {goal} cases</Text>
      </Inline>
      <ProgressMeter label="Certification cases" value={done} max={goal} className={cn("h-2", reached && GREEN_BAR)} />
      <Stack gap="xs">
        {rows.map((row) => (
          <Inline key={row.type} gap="xs">
            <Text as="span" tone="muted" className="flex-1">{row.label}</Text>
            {row.extra > 0 && <StatusPill tone="success" dot={false}>+{row.extra} extra</StatusPill>}
            <Text as="span" weight="semibold" numeric>{row.done} of {row.goal}</Text>
          </Inline>
        ))}
      </Stack>
      <Inline gap="xs">
        <Button intent="primary" onClick={() => setSheet("tracker")}>View tracker</Button>
        <Button onClick={() => setSheet("target")}>Edit target</Button>
      </Inline>
      {sheets}
    </Card>
  );
}

/**
 * Asks for the target at the first sign-in, after the language question. Healers from before the
 * tracker have none saved, so they are asked the same way. Once this browser holds the answer, the
 * server isn't asked again. What comes after the question, such as the release popup, goes inside.
 */
export function CertificationPrompt({ children }: { children?: ReactNode }) {
  const { user } = useAuth();
  const healerId = user?.id ?? "";
  const [answered] = useState(() => certificationAnswer(healerId) !== null);
  return !healerId || answered ? children : <AskTarget healerId={healerId}>{children}</AskTarget>;
}

function AskTarget({ healerId, children }: { healerId: string; children?: ReactNode }) {
  const { data, isLoading } = useCertification();
  const languageDone = useSyncExternalStore(subscribeLanguageAnswered, () => hasAnsweredLanguage(healerId));
  const [later, setLater] = useState(false);
  const ask = data !== undefined && !data.target && !later;

  // The screen tour waits while this is on the page, so it never opens under the question.
  if (isLoading || (ask && !languageDone)) return <span hidden data-tour-wait="" />;
  if (!ask) return children;
  return (
    <TargetSheet
      open
      target={null}
      closeLabel="Ask me later"
      onClose={() => {
        // Also runs after a save, which has already remembered the answer.
        if (!certificationAnswer(healerId)) rememberAnswer(healerId, "LATER");
        setLater(true);
      }}
    />
  );
}
