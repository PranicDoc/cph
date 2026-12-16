import { RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { RoleUsersTab } from "@/components/admin/roles/RoleUsersTab";
import { useRoleForm } from "@/hooks/admin/useRoleForm";
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Form,
  FormActions,
  Grid,
  Page,
  PageHeader,
  ResponsiveSheet,
  SegmentedControl,
  Skeleton,
  Stack,
  StatusPill,
  Text,
  TextAreaField,
  TextField,
  TextLink,
} from "@/ui-new/ds";
import { PermissionMatrix } from "./roles/PermissionMatrix";

/** Creates or edits a role: its name, then what it may do, with a review step before saving. */
export default function RoleFormScreen() {
  const navigate = useNavigate();
  const f = useRoleForm();
  const { isEdit, canSave, catalog } = f;

  const header = (
    <PageHeader
      eyebrow={<TextLink to="/admin/roles">Roles & permissions</TextLink>}
      title={!canSave ? "View role" : isEdit ? "Edit role" : "New role"}
      description={isEdit && f.roleQuery.data ? f.roleQuery.data.name : "Name the role, then choose what it can do."}
    />
  );

  if (f.catalogQuery.isError) {
    return (
      <Page>
        {header}
        <Banner
          tone="danger"
          title="Couldn't load the permission catalog."
          actions={
            <Button size="sm" icon={<RefreshCw />} onClick={() => void f.catalogQuery.refetch()}>
              Retry
            </Button>
          }
        >
          The role form needs it to know which permissions each resource allows.
        </Banner>
      </Page>
    );
  }

  if (!catalog || !f.seeded) {
    return (
      <Page>
        {header}
        <Stack gap="md" data-testid="role-form-skeleton" aria-busy="true">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </Stack>
      </Page>
    );
  }

  const busy = f.activeMutation.isPending;
  const sortedResources = Object.keys(f.grants).sort((a, b) => f.labelForResource(a).localeCompare(f.labelForResource(b)));

  return (
    <Page>
      {header}
      {isEdit && (
        <SegmentedControl
          label="Section"
          value={f.tab}
          onChange={f.setTab}
          segments={[
            { value: "permissions", label: "Permissions" },
            { value: "users", label: "Users assigned" },
          ]}
        />
      )}

      {f.tab === "users" && f.id ? (
        <Card padding="md">
          <RoleUsersTab roleId={f.id} roleName={f.roleQuery.data?.name ?? "Role"} />
        </Card>
      ) : (
        <Form onSubmit={() => f.handleReviewClick()} gap="lg">
          {f.bannerErrors.length > 0 && (
            <Banner tone="danger" title={`${f.bannerErrors.length} ${f.bannerErrors.length === 1 ? "thing needs" : "things need"} fixing`}>
              {f.bannerErrors.join(", and ").replace(/^./, (c) => c.toUpperCase())}.
            </Banner>
          )}

          <Card padding="lg" title="Details">
            <Grid columns={2} gap="md">
              <TextField
                label="Role name"
                required
                value={f.name}
                disabled={!canSave}
                error={f.nameError ?? undefined}
                onChange={(e) => {
                  f.setName(e.target.value);
                  f.setNameError(null);
                }}
              />
              <TextAreaField label="Description" help="Optional." rows={2} value={f.description} disabled={!canSave} onChange={(e) => f.setDescription(e.target.value)} />
            </Grid>
          </Card>

          {isEdit && (f.changeCount > 0 || f.detailsEdited) && (
            <Banner
              tone="info"
              title={
                f.changeCount > 0
                  ? `${f.changeCount} unsaved change${f.changeCount === 1 ? "" : "s"}: ${f.diff.added.length} added, ${f.diff.removed.length} removed`
                  : "Role details edited"
              }
            >
              <Stack as="ul" gap="none">
                {f.diff.added.map((line) => (
                  <Text as="li" key={`+${line}`} size="sm" tone="success">
                    + {line} added
                  </Text>
                ))}
                {f.diff.removed.map((line) => (
                  <Text as="li" key={`-${line}`} size="sm" tone="danger">
                    − {line} removed
                  </Text>
                ))}
              </Stack>
            </Banner>
          )}

          <Card padding="lg" title="Resource permissions" description={`${f.addedCount} of ${catalog.length} resources added`}>
            <PermissionMatrix catalog={catalog} value={f.grants} onChange={f.applyGrants} disabled={busy || !canSave} />
          </Card>

          {f.resourceError && (
            <Text size="sm" tone="danger">
              {f.resourceError}
            </Text>
          )}
          {f.lockoutError && <Banner tone="danger" title={f.lockoutError} />}

          <FormActions>
            <Button intent="secondary" onClick={() => navigate("/admin/roles")}>
              {canSave ? "Cancel" : "Back"}
            </Button>
            {canSave && (
              <Button intent="primary" type="submit" disabled={busy}>
                {busy ? (isEdit ? "Saving…" : "Creating…") : isEdit ? "Review & save changes" : "Review & save"}
              </Button>
            )}
          </FormActions>
        </Form>
      )}

      <ResponsiveSheet
        open={f.reviewOpen}
        onOpenChange={f.setReviewOpen}
        size="lg"
        title={`Review "${f.name.trim() || "this role"}"`}
        description="Confirm the full permission mapping before saving. You can still go back and change anything."
        footer={
          <>
            <Button intent="secondary" onClick={() => f.setReviewOpen(false)}>
              Back to edit
            </Button>
            <Button intent="primary" onClick={f.doSubmit} disabled={busy}>
              {isEdit ? "Confirm & save changes" : "Confirm & save role"}
            </Button>
          </>
        }
      >
        <Stack as="ul" gap="xs">
          {sortedResources.map((resource) => {
            const verbs = f.grants[resource] ?? [];
            const readOnly = verbs.length > 0 && verbs.every((v) => v === "READ");
            return (
              <Card as="li" key={resource} padding="sm" title={f.labelForResource(resource)} titleLevel={4} actions={readOnly && <StatusPill tone="warning">Read only</StatusPill>}>
                <Text size="sm" tone={verbs.length ? "default" : "muted"}>
                  {verbs.length ? verbs.map((v) => f.labelForVerb(resource, v)).join(", ") : "No permissions granted"}
                </Text>
              </Card>
            );
          })}
        </Stack>
      </ResponsiveSheet>

      {f.blocker.state === "blocked" && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && f.blocker.reset?.()}
          title="Discard unsaved changes?"
          description={
            f.addedCount > 0
              ? `You've configured permissions for ${f.addedCount} resource${f.addedCount === 1 ? "" : "s"}. Leaving now will discard everything on this page.`
              : "You've changed this role but haven't saved. Leaving now loses those changes."
          }
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          destructive
          onConfirm={() => f.blocker.proceed?.()}
        />
      )}
    </Page>
  );
}
