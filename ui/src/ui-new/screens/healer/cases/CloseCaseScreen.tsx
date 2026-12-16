import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { MultiSelect } from "@/components/ui/multi-select/multi-select";
import type { useCaseClosure } from "@/hooks/useCaseClosure";
import { useProtocols, type Protocol } from "@/hooks/admin/useMasterData";
import { hasReason, useCloseCasePage } from "@/hooks/useCloseCasePage";
import { HPU_BATCH_CHOICES } from "@/hooks/useHpuBatchSize";
import type { HPUTable } from "@/interfaces";
import { TEXT_LIMITS } from "@/lib/textLimits";
import ChakraDetail from "@/ui-new/closure/ChakraDetail";
import PriorityOrder from "@/ui-new/closure/PriorityOrder";
import { PickerHost } from "@/ui-new/closure/pickerHost";
import {
  Banner,
  Button,
  CompactSelect,
  Divider,
  Fieldset,
  FormActions,
  Heading,
  Inline,
  MasterDetail,
  Page,
  PageHeader,
  ProgressMeter,
  ResponsiveSheet,
  Stack,
  StatusPill,
  StepNavRow,
  SwitchRow,
  Text,
  TextAreaField,
} from "@/ui-new/ds";

type Closure = ReturnType<typeof useCaseClosure>;

/** The last step: protocols to recommend, comments, and whether healing continues. */
function WrapUpStep({ closure }: { closure: Closure }) {
  const { data: supplementary = [], isLoading } = useProtocols("SUPPLEMENTARY");
  const { comments, setComments, isHealingContinued, setIsHealingContinued, selectedProtocols, setSelectedProtocols } = closure;
  return (
    <Stack gap="lg">
      <Fieldset label="Recommended protocols for the patient" className="gap-2">
        <Text size="sm" tone="muted">Recommended protocols for the patient</Text>
        <MultiSelect
          options={supplementary}
          value={selectedProtocols}
          onChange={setSelectedProtocols}
          getOptionKey={(p: Protocol) => p.id}
          getOptionLabel={(p: Protocol) => p.name}
          placeholder="Add protocol"
          title="Recommended protocols"
          loading={isLoading}
        />
      </Fieldset>
      <TextAreaField
        label="Comments"
        value={comments}
        onChange={(e) => setComments(e.target.value)}
        maxLength={TEXT_LIMITS.closureComments}
        labelAside={`${comments.length}/${TEXT_LIMITS.closureComments}`}
      />
      <SwitchRow label="Healing will continue" checked={isHealingContinued} onCheckedChange={setIsHealingContinued} />
    </Stack>
  );
}

/** Close a case: a reason and colours for each scanned chakra, their priority, then the wrap-up. */
export default function CloseCaseScreen() {
  const p = useCloseCasePage();
  const { rows, row, selected, closure, busy, wrapIndex } = p;

  const closeButton = (block?: boolean) => (
    <Button intent="primary" size="lg" block={block} onClick={p.closeCase} disabled={!closure.loaded || busy} loading={closure.closeMutation.isPending}>
      {closure.closeMutation.isPending ? "Closing..." : "Close case"}
    </Button>
  );

  const chakraState = (r: HPUTable | null) =>
    r ? (
      hasReason(r) ? <StatusPill tone="success">Done</StatusPill> : <StatusPill tone="warning">To do</StatusPill>
    ) : (
      <StatusPill tone="neutral">Last</StatusPill>
    );

  const stepRow = (i: number, title: string, summary: string, trailing: React.ReactNode) => (
    <StepNavRow
      key={title}
      ref={(el) => {
        p.rowRefs.current[i] = el;
      }}
      title={title}
      summary={summary}
      trailing={trailing}
      current={selected === i}
      disabled={busy}
      onSelect={() => p.open(i)}
    />
  );

  const list = (
    <>
      <Stack gap="xs" className="px-3 pt-2 pb-1">
        <Inline justify="between">
          <Text as="span" weight="semibold" className="max-md:hidden">Chakras</Text>
          <Text as="span" size="sm" tone="muted">{p.loading ? "Loading..." : `${p.done} of ${rows.length} done`}</Text>
        </Inline>
        <ProgressMeter label="Chakras done" value={p.done} max={rows.length} />
        <Inline justify="between" className="pt-1">
          <CompactSelect label="Save after" value={p.batch.choice} onChange={p.batch.setChoice} options={HPU_BATCH_CHOICES} />
          {p.dirtyCount > 0 ? (
            <Text as="span" size="sm" tone="muted">{p.dirtyCount} not saved yet</Text>
          ) : (
            p.orderDirty && <Text as="span" size="sm" tone="muted">Order not saved yet</Text>
          )}
        </Inline>
      </Stack>
      <Divider />
      {rows.map((r, i) => stepRow(i, r.chakra, hasReason(r) ? r.reason ?? "" : "Needs a reason", chakraState(r)))}
      {p.hasPriority &&
        stepRow(
          rows.length,
          "Priority order",
          p.orderBlocked ? "Numbers need fixing" : "Highest priority first",
          p.orderBlocked ? <StatusPill tone="warning">Fix</StatusPill> : null
        )}
      <Divider />
      {stepRow(wrapIndex, "Wrap up", "Protocols, comments, continued?", chakraState(null))}
    </>
  );

  const count = p.isWrapUp ? (
    <Text as="span" size="sm" tone={p.allDone ? "success" : "muted"}>
      {p.done} of {rows.length} chakras done
    </Text>
  ) : p.isPriority ? (
    <Text as="span" size="sm" tone="muted">{p.priority.length} chakras</Text>
  ) : (
    <Text as="span" size="sm" tone="muted">
      chakra {selected + 1} of {rows.length}
    </Text>
  );

  const detail = p.ready && (
    <>
      <Stack gap="xs" className="border-b border-[var(--hl-hair)] px-5 pt-4 pb-3">
        <Button intent="link" icon={<ChevronLeft />} onClick={p.backToList} className="md:hidden">
          All chakras
        </Button>
        <Inline justify="between" align="baseline">
          <Heading level={2} ref={p.headingRef} tabIndex={-1}>
            {p.nameOf(selected)}
          </Heading>
          {count}
        </Inline>
      </Stack>
      <Stack className="px-5 py-5">
        {p.isWrapUp ? (
          <WrapUpStep closure={closure} />
        ) : p.isPriority ? (
          <PriorityOrder order={p.priority} overrides={p.overrides} onChange={p.changeOrder} />
        ) : (
          <PickerHost.Provider value={p.panel}>
            <ChakraDetail key={row.chakra} row={row} colors={p.colors} picksFor={p.picksFor} showError={p.reasonError === row.chakra} onChange={p.editRow} />
          </PickerHost.Provider>
        )}
      </Stack>
      <FormActions className="mt-auto rounded-b-[inherit] px-5 pb-4">
        {selected > 0 ? (
          <Button icon={<ChevronLeft />} onClick={() => p.open(selected - 1)} disabled={busy}>
            {p.nameOf(selected - 1)}
          </Button>
        ) : (
          <Text as="span" size="sm" tone="muted">Step 1</Text>
        )}
        {p.isWrapUp ? (
          closeButton()
        ) : (
          <Button
            intent="primary"
            trailingIcon={p.save.isPending ? undefined : <ChevronRight />}
            onClick={p.saveAndNext}
            disabled={busy || (p.isPriority && p.orderBlocked)}
          >
            {p.save.isPending ? "Saving..." : `${p.willSave ? "Save and next" : "Next"}: ${p.nameOf(selected + 1)}`}
          </Button>
        )}
      </FormActions>
    </>
  );

  return (
    <Page width="default">
      <PageHeader
        eyebrow={
          <Button intent="link" icon={<ArrowLeft />} onClick={() => p.navigate(-1)}>
            Back to session
          </Button>
        }
        title={p.patient ? `Close case for ${p.patient.firstName} ${p.patient.lastName}` : "Close case"}
        description="Say why you worked on each chakra and the colours you used. Then wrap up."
        actions={<Inline className="max-md:hidden">{closeButton()}</Inline>}
      />
      {closure.loadFailed && (
        <Banner tone="danger" title="Couldn't load this case's closure details">
          Reload the page to close the case.
        </Banner>
      )}
      <MasterDetail listLabel="Close case steps" showDetail={p.detailOpen} detailRef={p.setPanel} list={list} detail={detail} />
      {!p.detailOpen && <FormActions className="md:hidden">{closeButton(true)}</FormActions>}

      <ResponsiveSheet
        open={p.leaving.state === "blocked"}
        onOpenChange={(open) => !open && p.leaving.reset?.()}
        title="Chakras not saved yet"
        footer={
          <>
            <Button onClick={() => p.leaving.reset?.()}>Stay</Button>
            <Button onClick={() => p.leaving.proceed?.()}>Leave without saving</Button>
            <Button
              intent="primary"
              disabled={!p.canSave || busy}
              onClick={() => p.send(rows.filter(hasReason), () => p.leaving.proceed?.(), true)}
            >
              Save and leave
            </Button>
          </>
        }
      >
        <Text>
          {p.orderBlocked
            ? "Fix the priority order numbers before saving, or leave without saving."
            : p.unsaved.length > 0
            ? `Add a reason for ${p.unsaved[0].chakra} before saving, or leave without saving.`
            : "Chakras without a reason can't be saved. The others can be saved before you leave."}
        </Text>
      </ResponsiveSheet>
      {p.approvedEdit.dialog}
    </Page>
  );
}
