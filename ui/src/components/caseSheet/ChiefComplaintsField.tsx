import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TEXT_LIMITS } from "@/lib/textLimits";
import {
  type ChiefComplaintRow,
  DURATION_UNITS,
  MAX_CHIEF_COMPLAINTS,
  MAX_DURATION,
  durationError,
  emptyComplaintRow,
  isFilledRow,
  periodError,
} from "@/lib/chiefComplaints";
import { usePhrase } from "@/i18n/phrases";

// Phone: the problem and its remove button on the first line, duration and period under it.
// Wider screens: everything on one line. The fields line up in every block, however many are added.
const BLOCK_GRID =
  "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] md:grid-cols-[minmax(0,1fr)_7.5rem_9.5rem_2.5rem]";

/**
 * The chief complaints, one block per problem, each field with its label above it. A blank problem is skipped on save; a problem
 * needs both a duration and a period. Up to 10 problems.
 */
export function ChiefComplaintsField({
  value,
  onChange,
  readOnly,
}: {
  value: ChiefComplaintRow[];
  onChange: (rows: ChiefComplaintRow[]) => void;
  readOnly?: boolean;
}) {
  const tr = usePhrase();
  const rows = value?.length ? value : [emptyComplaintRow()];
  // A row's problems are flagged once the person has left it, not while they are still typing it.
  const [visited, setVisited] = useState<Set<number>>(new Set());
  const markVisited = (i: number) => setVisited((s) => (s.has(i) ? s : new Set(s).add(i)));

  const update = (i: number, patch: Partial<ChiefComplaintRow>) =>
    onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => {
    const next = rows.filter((_, idx) => idx !== i);
    onChange(next.length ? next : [emptyComplaintRow()]);
    setVisited(new Set());
  };
  const atLimit = rows.length >= MAX_CHIEF_COMPLAINTS;

  return (
    <div className="space-y-3">
        {rows.map((row, i) => {
          const showErrors = visited.has(i);
          const dErr = showErrors ? durationError(row) : undefined;
          const pErr = showErrors ? periodError(row) : undefined;
          const missingDuration = row.legacy && isFilledRow(row) && (durationError(row) || periodError(row));
          return (
            <div
              key={row.id ?? i}
              role="group"
              aria-label={tr(`Problem ${i + 1}`)}
              className={`grid items-start gap-3 rounded-lg border border-border p-3 ${BLOCK_GRID} ${missingDuration ? "bg-amber-50 dark:bg-amber-950/20" : ""}`}
            >
              <div className="col-span-2 space-y-1.5 md:col-span-1">
                <Label htmlFor={`cc-problem-${i}`}>{tr("Problem")}</Label>
                <Input
                  id={`cc-problem-${i}`}
                  aria-label={tr(`Problem ${i + 1}`)}
                  value={row.problem}
                  maxLength={TEXT_LIMITS.shortText}
                  disabled={readOnly}
                  placeholder={tr(i === 0 ? "E.g. Stomachache" : "Add another problem")}
                  onChange={(e) => update(i, { problem: e.target.value })}
                  onBlur={() => markVisited(i)}
                />
                {missingDuration && (
                  <span className="inline-flex h-6 items-center rounded-full bg-amber-100 px-2.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                    {tr("Duration missing")}
                  </span>
                )}
              </div>
              <div className="space-y-1.5 max-md:row-start-2">
                <Label htmlFor={`cc-duration-${i}`}>{tr("Duration")}</Label>
                <Input
                  id={`cc-duration-${i}`}
                  aria-label={tr(`Duration ${i + 1}`)}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_DURATION}
                  step={1}
                  value={row.durationValue ?? ""}
                  disabled={readOnly}
                  aria-invalid={!!dErr || undefined}
                  onChange={(e) => update(i, { durationValue: e.target.value })}
                  onBlur={() => markVisited(i)}
                />
                {dErr && <p className="text-xs text-danger">{tr(dErr)}</p>}
              </div>
              <div className="space-y-1.5 max-md:row-start-2">
                <Label htmlFor={`cc-period-${i}`}>{tr("Period")}</Label>
                <Select
                  value={row.durationUnit || ""}
                  disabled={readOnly}
                  onValueChange={(v) => { update(i, { durationUnit: v as ChiefComplaintRow["durationUnit"] }); markVisited(i); }}
                >
                  <SelectTrigger id={`cc-period-${i}`} aria-label={tr(`Period ${i + 1}`)} className="w-full px-2 md:px-3" aria-invalid={!!pErr || undefined}>
                    <SelectValue placeholder={tr("Select")} />
                  </SelectTrigger>
                  <SelectContent>
                    {DURATION_UNITS.map((u) => (
                      <SelectItem key={u.value} value={u.value}>{tr(u.label)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {pErr && <p className="text-xs text-danger">{tr(pErr)}</p>}
              </div>
              {!readOnly && (
                // An empty label line above the button keeps it level with the fields.
                <div className="space-y-1.5">
                  <Label aria-hidden="true" className="invisible">&nbsp;</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={tr(`Remove problem ${i + 1}`)}
                    onClick={() => remove(i)}
                    className="h-10.5 text-danger"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      {!readOnly && (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={atLimit}
            onClick={() => onChange([...rows, emptyComplaintRow()])}
          >
            <Plus className="h-4 w-4" /> {tr("Add problem")}
          </Button>
          {atLimit && <span className="text-xs text-muted-foreground">{tr(`You can add up to ${MAX_CHIEF_COMPLAINTS} problems`)}</span>}
        </div>
      )}
    </div>
  );
}
