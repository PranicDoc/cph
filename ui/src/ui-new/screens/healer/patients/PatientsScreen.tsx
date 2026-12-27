import { FileUp, Link2, Plus, SlidersHorizontal } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePatientList } from "@/context/PatientContext";
import { useCaseImportEnabled } from "@/hooks/useCaseImports";
import { useCaseReviewStatuses } from "@/hooks/useCaseReviewStatuses";
import { UpgradeModal } from "@/components/UpgradeModal";
import { Button, Inline, Page, PageHeader, SearchField, Stack, Tag, Text, Toolbar } from "@/ui-new/ds";
import { FeedbackLinkSheet } from "../feedback/FeedbackLinkSheet";
import { CaseImportsCard } from "./import/CaseImportsCard";
import { CaseImportSheet } from "./import/CaseImportSheet";
import { DeletePatientDialog, StartCaseDialog } from "./PatientDialogs";
import { PatientFiltersSheet } from "./PatientFiltersSheet";
import { PatientsTable } from "./PatientsTable";
import { SelfRegistrationLinkSheet } from "./SelfRegistrationLinkSheet";
import { usePatientCaseActions } from "./usePatientCaseActions";
import { usePatientFilters } from "./usePatientFilters";

/** The healer's patient directory, built from the Healing Ark component library. */
export default function PatientsScreen() {
  const filters = usePatientFilters();
  const actions = usePatientCaseActions();
  const { patients, isLoading } = usePatientList(filters.query);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const canImport = useCaseImportEnabled();
  const [importOpen, setImportOpen] = useState(false);
  const closeLink = useCallback((open: boolean) => setLinkOpen(open), []);

  // Only a closed or continued case can have a PDF, and only those can be sent for review.
  const reviewableCaseIds = useMemo(
    () =>
      (patients ?? [])
        .filter((p) => p.healingCaseId && (p.status === "CLOSED" || p.status === "CONTINUED"))
        .map((p) => p.healingCaseId),
    [patients]
  );
  const { data: reviews } = useCaseReviewStatuses(reviewableCaseIds);

  const visible = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    if (!q) return patients ?? [];
    return (patients ?? []).filter((p) =>
      [p.firstName, p.lastName, p.fullName, p.contact, p.patientCode]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [patients, filters.search]);

  const narrowed = filters.search.trim() !== "" || filters.activeCount > 0;

  return (
    <Page>
      <PageHeader
        eyebrow="Patients"
        title="Patient directory"
        description="Everyone you have registered, with the state of their latest case."
        actions={
          <>
            {canImport && (
              <Button intent="secondary" icon={<FileUp />} onClick={() => setImportOpen(true)}>
                Import old case
              </Button>
            )}
            <Button intent="primary" icon={<Link2 />} onClick={() => setLinkOpen(true)}>
              Self-registration link
            </Button>
            <Button asChild intent="primary" icon={<Plus />}>
              <Link to="/registration">New patient</Link>
            </Button>
          </>
        }
      />

      <Stack gap="sm">
        {canImport && <CaseImportsCard />}
        <Toolbar label="Search and filter patients">
          <SearchField
            label="Search patients"
            placeholder="Search by name, phone or patient ID"
            value={filters.search}
            onChange={filters.setSearch}
            className="min-w-0 flex-1 sm:max-w-md"
          />
          <Inline gap="sm" className="ml-auto">
            {!isLoading && (
              <Text as="span" size="sm" tone="muted" numeric aria-live="polite" className="hl-on-ground">
                {visible.length === 1 ? "1 patient" : `${visible.length} patients`}
              </Text>
            )}
            <Button
              intent="secondary"
              icon={<SlidersHorizontal />}
              trailingIcon={filters.activeCount > 0 ? <Tag tone="brand">{filters.activeCount}</Tag> : undefined}
              aria-label={filters.activeCount > 0 ? `Filters, ${filters.activeCount} on` : "Filters"}
              onClick={() => setFiltersOpen(true)}
            >
              Filters
            </Button>
          </Inline>
        </Toolbar>

        <PatientsTable
          patients={visible}
          loading={isLoading}
          actions={actions}
          reviews={reviews}
          filtered={narrowed}
          onClearFilters={() => {
            filters.setSearch("");
            filters.reset();
          }}
        />
      </Stack>

      <PatientFiltersSheet open={filtersOpen} onOpenChange={setFiltersOpen} filters={filters} />
      {canImport && <CaseImportSheet open={importOpen} onOpenChange={setImportOpen} />}
      <SelfRegistrationLinkSheet open={linkOpen} onOpenChange={closeLink} />
      <FeedbackLinkSheet target={actions.shareFeedback.target} onClose={actions.shareFeedback.close} />
      <StartCaseDialog
        patient={actions.start.target}
        creditsLeft={actions.creditsLeft}
        pending={actions.start.pending}
        onCancel={actions.start.cancel}
        onConfirm={actions.start.confirm}
      />
      <DeletePatientDialog
        patient={actions.remove.target}
        pending={actions.remove.pending}
        onCancel={actions.remove.cancel}
        onConfirm={actions.remove.confirm}
      />
      {actions.upgrade.open && (
        <UpgradeModal
          isOpen
          ownerId={actions.upgrade.ownerId}
          ownerType="HEALER"
          onClose={actions.upgrade.close}
          onRetry={actions.upgrade.retry}
        />
      )}
    </Page>
  );
}
