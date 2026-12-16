import { useNavigate } from "react-router-dom";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PermissionToggleGrid } from "@/components/admin/roles/PermissionToggleGrid";
import { ResourcePickerDialog } from "@/components/admin/roles/ResourcePickerDialog";
import { RoleUsersTab } from "@/components/admin/roles/RoleUsersTab";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useRoleForm } from "@/hooks/admin/useRoleForm";
import { cn } from "@/lib/utils";
import { useUiVersion } from "../../ui-version";
import { PermissionsPicker } from "../../ui-new/admin/PermissionsPicker";

/**
 * Role Management mockup Screens 4–9. One component covers create
 * (`/admin/roles/new`) and edit (`/admin/roles/:id/edit`); edit mode adds a
 * Permissions / Users-assigned tab strip, a change-diff banner, and pre-fills
 * from the saved role. Submit opens a review modal (Screen 7) before the
 * mutation actually fires. D-10's "name + at least one resource" gate renders
 * as a top alert banner plus inline field errors, never a disabled button.
 */
export default function RoleFormPage() {
  const { isNewView } = useUiVersion();
  const {
    id,
    isEdit,
    canSave,
    tab,
    setTab,
    catalogQuery,
    roleQuery,
    catalog,
    activeMutation,
    name,
    setName,
    description,
    setDescription,
    grants,
    seeded,
    baselineGrants,
    nameError,
    setNameError,
    resourceError,
    lockoutError,
    pickerOpen,
    setPickerOpen,
    reviewOpen,
    setReviewOpen,
    blocker,
    labelForResource,
    labelForVerb,
    applyGrants,
    handlePickerConfirm,
    handleRemoveResource,
    diff,
    changeCount,
    detailsEdited,
    bannerErrors,
    handleReviewClick,
    doSubmit,
    addedCount,
  } = useRoleForm();
  const navigate = useNavigate();

  const breadcrumb = isEdit
    ? `Admin / Roles & Permissions / ${roleQuery.data?.name ?? "…"}`
    : "Admin / Roles & Permissions";

  const heading = isNewView ? (
    <div className="page-head" style={{ marginBottom: 16 }}>
      <div>
        <h1>{!canSave ? "View role" : isEdit ? "Edit role" : "New role"}</h1>
        <p className="muted" style={{ marginTop: 6 }}>Name the role, then choose what it can do.</p>
      </div>
    </div>
  ) : (
    <div className="mb-4">
      <div className="mb-1.5 text-xs text-text-light">{breadcrumb}</div>
      <h1 className="text-xl font-bold text-text md:text-2xl">
        {!canSave ? "View role" : isEdit ? "Edit role" : "Create role"}
      </h1>
    </div>
  );

  if (catalogQuery.isError) {
    return (
      <div>
        {heading}
        <div className="flex w-full flex-col items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-6">
          <p className="text-sm text-destructive">
            Couldn't load the permission catalog. The role form needs it to know
            which permissions each resource allows.
          </p>
          <Button variant="outline" size="sm" onClick={() => catalogQuery.refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!catalog || !seeded) {
    return (
      <div>
        {heading}
        <div
          className="w-full space-y-4"
          data-testid="role-form-skeleton"
          aria-busy="true"
        >
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  const tabs = isEdit && (
    <div className="mb-5 flex gap-6 border-b border-border">
      {(["permissions", "users"] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => setTab(t)}
          className={cn(
            "-mb-px border-b-2 border-transparent py-2.5 text-sm font-semibold text-text-light",
            tab === t && "border-primary text-primary",
          )}
        >
          {t === "permissions" ? "Permissions" : "Users assigned"}
        </button>
      ))}
    </div>
  );

  return (
    <div className={isNewView ? "hlx" : undefined}>
      {heading}
      {tabs}

      {tab === "users" && id ? (
        <RoleUsersTab roleId={id} roleName={roleQuery.data?.name ?? "Role"} />
      ) : (
        <form onSubmit={handleReviewClick} className="w-full space-y-4">
          {bannerErrors.length > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-destructive" />
              <p className="text-[12.5px] leading-relaxed text-destructive">
                <strong>
                  {bannerErrors.length}{" "}
                  {bannerErrors.length === 1 ? "thing needs" : "things need"}{" "}
                  fixing
                </strong>{" "}
                — {bannerErrors.join(", and ")}.
              </p>
            </div>
          )}

          {/* Name + description card */}
          <div className="flex flex-col gap-5 rounded-xl border border-border bg-card p-6 md:flex-row">
            <div className="md:flex-1">
              <div className="mb-1.5 flex items-center gap-1">
                <Label htmlFor="role-name">Role name</Label>
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </div>
              <Input
                id="role-name"
                value={name}
                disabled={!canSave}
                onChange={(event) => {
                  setName(event.target.value);
                  setNameError(null);
                }}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? "role-name-error" : undefined}
              />
              {nameError && (
                <p id="role-name-error" className="mt-1 text-xs text-destructive">
                  {nameError}
                </p>
              )}
            </div>
            <div className="md:flex-[2]">
              <Label htmlFor="role-description" className="mb-1.5 block">
                Description
              </Label>
              <Textarea
                id="role-description"
                value={description}
                disabled={!canSave}
                onChange={(event) => setDescription(event.target.value)}
              />
              <p className="mt-1 text-xs text-text-light">Optional.</p>
            </div>
          </div>

          {/* Change-diff banner (edit mode) */}
          {isEdit && (changeCount > 0 || detailsEdited) && (
            <div className="rounded-lg border border-primary/25 bg-primary/[0.06] px-4 py-3">
              <div className="mb-1.5 text-[12.5px] font-semibold text-primary-dark">
                {changeCount > 0
                  ? `${changeCount} unsaved change${
                      changeCount === 1 ? "" : "s"
                    } — ${diff.added.length} added, ${diff.removed.length} removed`
                  : "Role details edited"}
              </div>
              {diff.added.map((line) => (
                <div key={`+${line}`} className="text-xs text-green-700">
                  + {line} added
                </div>
              ))}
              {diff.removed.map((line) => (
                <div key={`-${line}`} className="text-xs text-destructive">
                  − {line} removed
                </div>
              ))}
            </div>
          )}

          {/* Resource permissions card */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="text-[13px] font-semibold text-text">
                Resource permissions
              </div>
              <div className="text-xs text-text-light">
                {addedCount} of {catalog.length} resources added
              </div>
            </div>
            <div className="flex flex-1 px-4 py-4 sm:px-5">
              {isNewView ? (
                <div className="hlx" style={{ width: "100%" }}>
                  <PermissionsPicker catalog={catalog} value={grants} onChange={applyGrants} disabled={activeMutation.isPending || !canSave} />
                </div>
              ) : (
              <PermissionToggleGrid
                catalog={catalog}
                value={grants}
                onChange={applyGrants}
                onRemoveResource={handleRemoveResource}
                onAddResource={() => setPickerOpen(true)}
                baseline={isEdit ? baselineGrants : undefined}
                disabled={activeMutation.isPending || !canSave}
              />
              )}
            </div>
          </div>

          {resourceError && (
            <p className="text-xs text-destructive">{resourceError}</p>
          )}
          {lockoutError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {lockoutError}
            </p>
          )}

          {/* Footer actions */}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => navigate("/admin/roles")}
            >
              {canSave ? "Cancel" : "Back"}
            </Button>
            {canSave && <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={activeMutation.isPending}
            >
              {activeMutation.isPending
                ? isEdit
                  ? "Saving…"
                  : "Creating…"
                : isEdit
                  ? "Review & save changes"
                  : "Review & save"}
            </Button>}
          </div>
        </form>
      )}

      <ResourcePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        catalog={catalog}
        alreadyAdded={Object.keys(grants)}
        onConfirm={handlePickerConfirm}
      />

      {/* Review-before-save modal (Screen 7) */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Review "{name.trim() || "this role"}"
            </DialogTitle>
            <DialogDescription>
              Confirm the full permission mapping before saving. You can still go
              back and change anything.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[420px] space-y-3 overflow-auto py-1">
            {Object.keys(grants)
              .sort((a, b) =>
                labelForResource(a).localeCompare(labelForResource(b)),
              )
              .map((resource) => {
                const verbs = grants[resource] ?? [];
                const readOnly = verbs.length > 0 && verbs.every((v) => v === "READ");
                return (
                  <div
                    key={resource}
                    className="rounded-lg border border-border px-3.5 py-3"
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <div className="text-[13px] font-semibold text-text">
                        {labelForResource(resource)}
                      </div>
                      {readOnly && (
                        <span className="text-[10.5px] font-semibold text-amber-500">
                          READ ONLY
                        </span>
                      )}
                    </div>
                    <div
                      className={cn(
                        "text-[12.5px]",
                        verbs.length ? "text-text" : "text-text-light",
                      )}
                    >
                      {verbs.length
                        ? verbs
                            .map((v) => labelForVerb(resource, v))
                            .join(", ")
                        : "No permissions granted"}
                    </div>
                  </div>
                );
              })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>
              Back to edit
            </Button>
            <Button onClick={doSubmit} disabled={activeMutation.isPending}>
              {isEdit ? "Confirm & save changes" : "Confirm & save role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {blocker.state === "blocked" && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) blocker.reset?.();
          }}
          title="Discard unsaved changes?"
          description={
            addedCount > 0
              ? `You've configured permissions for ${addedCount} resource${
                  addedCount === 1 ? "" : "s"
                }. Leaving now will discard everything on this page.`
              : "You've changed this role but haven't saved. Leaving now loses those changes."
          }
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          destructive
          onConfirm={() => blocker.proceed?.()}
        />
      )}
    </div>
  );
}
