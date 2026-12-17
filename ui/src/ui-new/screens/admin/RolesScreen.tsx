import { formatDistanceToNow } from "date-fns";
import { ArrowDown, ArrowUp, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useDeleteRole, useRbacRoles, type RoleSummary } from "@/hooks/admin/useRbacRoles";
import { useCan } from "@/hooks/useMyPermissions";
import { extractDetail } from "@/lib/utils";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Page,
  PageHeader,
  Pagination,
  ResponsiveTable,
  SearchField,
  Stack,
  Tag,
  Text,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";

const DEFAULT_SIZE = 20;
const SORT_ASC = "name,asc";
const SORT_DESC = "name,desc";
const SEARCH_DEBOUNCE_MS = 300;

function relative(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return "—";
  }
}

/** Roles and what each may do. Search, sort and paging live in the address, and the server pages the list. */
export default function RolesScreen() {
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const search = sp.get("search") ?? "";
  const page = Number(sp.get("page") ?? 0);
  const size = Number(sp.get("size") ?? DEFAULT_SIZE);
  const sort = sp.get("sort") ?? SORT_ASC;
  const { data, isLoading, isError, refetch } = useRbacRoles({ search, page, size, sort });
  const setParams = (patch: Record<string, string | null>) =>
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
      return next;
    });

  const [inputValue, setInputValue] = useState(search);
  useEffect(() => setInputValue(search), [search]);
  useEffect(() => {
    if (inputValue === search) return;
    const timer = setTimeout(() => setParams({ search: inputValue || null, page: "0" }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputValue, search]);

  const descending = sort === SORT_DESC;
  const deleteRole = useDeleteRole();
  const can = useCan();
  const canCreate = can("ROLES", "CREATE");
  const canUpdate = can("ROLES", "UPDATE");
  const canDelete = can("ROLES", "DELETE");
  const [target, setTarget] = useState<RoleSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeDelete = () => {
    setTarget(null);
    setDeleteError(null);
  };
  const confirmDelete = () => {
    if (!target) return;
    const name = target.name;
    setDeleteError(null);
    deleteRole.mutate(target.id, {
      onSuccess: () => {
        toast.success(`Role "${name}" deleted.`);
        closeDelete();
      },
      onError: (error: unknown) => {
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 409) {
          setDeleteError(extractDetail(error) ?? "This change would leave nobody able to manage roles, so it was blocked.");
          return;
        }
        closeDelete();
        toast.error(extractDetail(error) || "Failed to delete role");
      },
    });
  };
  const goNew = () => navigate("/admin/roles/new");
  const newButton = canCreate && (
    <Button intent="primary" icon={<Plus />} onClick={goNew}>
      New role
    </Button>
  );

  const columns: TableColumn<RoleSummary>[] = [
    {
      id: "name",
      header: (
        <Button
          intent="ghost"
          size="sm"
          className="-ml-2 h-7 px-2"
          trailingIcon={descending ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />}
          aria-label={`Role, sorted ${descending ? "Z to A" : "A to Z"}`}
          onClick={() => setParams({ sort: descending ? SORT_ASC : SORT_DESC, page: "0" })}
        >
          Role
        </Button>
      ),
      phone: "title",
      cell: (r) => (
        <Stack gap="none" className="min-w-0">
          <Text as="span" weight="semibold">
            {r.name}
          </Text>
          <Text as="span" size="sm" tone="muted" className="line-clamp-2 font-normal">
            {r.description && r.description.trim() ? r.description : "—"}
          </Text>
        </Stack>
      ),
    },
    { id: "resources", header: "Resources", phone: "detail", cell: (r) => <Tag>{r.resourceCount}</Tag> },
    { id: "users", header: "Users", phone: "trailing", align: "end", cell: (r) => <Text as="span" numeric>{r.userCount}</Text> },
    { id: "updated", header: "Updated", phone: "detail", cell: (r) => <Text as="span" size="sm" tone="muted">{relative(r.updatedAt)}</Text> },
  ];

  return (
    <Page>
      <PageHeader eyebrow="Access" title="Roles & permissions" description="Who can do what in the admin screens." actions={newButton} />
      <Stack gap="sm">
        <Toolbar label="Search roles">
          <SearchField label="Search roles" placeholder="Search roles" value={inputValue} onChange={setInputValue} className="w-full max-w-sm" />
          {data && (
            <Text as="span" size="sm" tone="muted" numeric>
              {data.totalElements} role{data.totalElements === 1 ? "" : "s"}
            </Text>
          )}
        </Toolbar>
        <ResponsiveTable
          label="Roles"
          columns={columns}
          rows={data?.content ?? []}
          rowKey={(r) => r.id}
          loading={isLoading && !data}
          error={isError ? "Couldn't load roles. Check your connection and try again." : undefined}
          onRetry={() => void refetch()}
          onRowSelect={canUpdate ? (r) => navigate(`/admin/roles/${r.id}/edit`) : undefined}
          rowSelectLabel={(r) => `Open ${r.name}`}
          rowActions={(r) => (
            <>
              {canUpdate && <IconButton label={`Edit ${r.name}`} icon={<Pencil />} onClick={() => navigate(`/admin/roles/${r.id}/edit`)} />}
              {canDelete && (
                <IconButton
                  label={`Delete ${r.name}`}
                  icon={<Trash2 />}
                  intent="danger"
                  onClick={() => {
                    setDeleteError(null);
                    setTarget(r);
                  }}
                />
              )}
            </>
          )}
          empty={
            <EmptyState
              icon={<ShieldCheck />}
              title={search ? `No roles match "${search}"` : "No roles yet"}
              description={
                search
                  ? "Try a different name, or clear the search to see every role."
                  : "Create your first role to give admin and ops users scoped access. You choose the resources a role covers, then toggle the permissions it grants."
              }
              actions={!search && newButton}
            />
          }
        />
        {data && <Pagination page={data.page} pageSize={size} total={data.totalElements} onPageChange={(p) => setParams({ page: String(p) })} label="Role pages" />}
      </Stack>

      {target && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && closeDelete()}
          title={`Delete "${target.name}"?`}
          description={
            <>
              {target.userCount > 0
                ? `This role is assigned to ${target.userCount} user${target.userCount === 1 ? "" : "s"}. Deleting it will immediately remove their access to every resource it grants. This can't be undone.`
                : `"${target.name}" will be permanently deleted. This can't be undone.`}
              {deleteError && <Banner tone="danger" title={deleteError} className="mt-3" />}
            </>
          }
          confirmLabel="Delete role"
          cancelLabel="Cancel"
          destructive
          loading={deleteRole.isPending}
          onConfirm={confirmDelete}
        />
      )}
    </Page>
  );
}
