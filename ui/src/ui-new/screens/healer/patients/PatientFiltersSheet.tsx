import { Check } from "lucide-react";
import type { PatientSortOption } from "@/context/PatientContext";
import { Button, Grid, ResponsiveSheet, SelectField, StatusPill, TextField } from "@/ui-new/ds";
import { CASE_STATUS, CASE_STATUS_ORDER } from "../../shared/caseStatus";
import { SORT_OPTIONS, type PatientFilters, type StatusFilter } from "./usePatientFilters";

const STATUS_OPTIONS = [
  { value: "ALL", label: "All statuses" },
  ...CASE_STATUS_ORDER.map((s) => ({ value: s, label: CASE_STATUS[s].label })),
];

/** Status, case-date and sort choices for the patient directory, in a side panel or bottom sheet. */
export function PatientFiltersSheet({
  open,
  onOpenChange,
  filters,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: PatientFilters;
}) {
  const sortOptions = SORT_OPTIONS.map((o) => ({
    value: o.value,
    label: o.value === filters.defaultSort ? `${o.label} (your default)` : o.label,
  }));

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      placement="side"
      title="Filter patients"
      description="Changes apply as you make them."
      footer={
        <>
          <Button intent="ghost" disabled={filters.activeCount === 0} onClick={filters.reset}>
            Reset to defaults
          </Button>
          <Button intent="primary" onClick={() => onOpenChange(false)}>Done</Button>
        </>
      }
    >
      <SelectField
        label="Case status"
        value={filters.status}
        onChange={(v) => filters.setStatus(v as StatusFilter)}
        options={STATUS_OPTIONS}
      />
      <Grid columns={2} gap="sm">
        <TextField
          label="Case date from"
          type="date"
          value={filters.startDate}
          max={filters.endDate || undefined}
          onChange={(e) => filters.setStartDate(e.target.value)}
        />
        <TextField
          label="Case date to"
          type="date"
          value={filters.endDate}
          min={filters.startDate || undefined}
          onChange={(e) => filters.setEndDate(e.target.value)}
        />
      </Grid>
      <SelectField
        label="Sort by"
        value={filters.sort}
        onChange={(v) => filters.setSort(v as PatientSortOption)}
        options={sortOptions}
        labelAside={
          filters.isDefaultSort ? (
            <StatusPill tone="success" dot={false}>
              <Check className="size-3" aria-hidden="true" /> Default
            </StatusPill>
          ) : (
            <Button intent="link" size="sm" onClick={filters.makeSortDefault}>
              Make this my default
            </Button>
          )
        }
      />
    </ResponsiveSheet>
  );
}
