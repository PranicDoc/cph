import { BookOpen, Plus, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  useCreateProtocol,
  useDeleteProtocol,
  useProtocolsPage,
  useSubmitProtocolImport,
  useUpdateProtocol,
  type Protocol,
  type ProtocolPayload,
} from "@/hooks/admin/useMasterData";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Form,
  Grid,
  Inline,
  Pagination,
  ResponsiveSheet,
  ResponsiveTable,
  SearchField,
  SegmentedControl,
  Stack,
  StatusPill,
  Text,
  TextAreaField,
  TextField,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";
import { ProtocolChakraColors } from "./ProtocolChakraColors";
import { orDash, useRowRules, type RowRules } from "./rules";
import { RowControls, SourcePill, UnlockControl } from "./shared";

/** Rows per page on the Protocols tab (paged and searched on the server). */
const PAGE_SIZE = 50;
type Kind = Protocol["protocolType"];

function ProtocolSheet({ initial, isSuperAdmin, rules, onClose }: { initial?: Protocol; isSuperAdmin: boolean; rules: RowRules; onClose: () => void }) {
  const formId = useId();
  const { user } = useAuth();
  const create = useCreateProtocol();
  const update = useUpdateProtocol();
  // A new protocol has no id yet, so chakras can't attach to it. Once it is created the sheet
  // stays open in edit mode, so its chakras and colors can be added straight away.
  const [protocol, setProtocol] = useState<Protocol | undefined>(initial);
  const [name, setName] = useState(initial?.name ?? "");
  const [book, setBook] = useState(initial?.sourceBook ?? "");
  const [pageNumber, setPageNumber] = useState(initial?.pageNumber?.toString() ?? "");
  const [kind, setKind] = useState<Kind>(initial?.protocolType ?? "PROTOCOL");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState("");
  const justCreated = !initial && Boolean(protocol);

  const submit = async () => {
    setError("");
    const page = parseInt(pageNumber, 10);
    if (!book.trim() || Number.isNaN(page)) return setError("Book and Page number are required.");
    const payload: ProtocolPayload = {
      name,
      sourceBook: book,
      pageNumber: page,
      category,
      description,
      chapter,
      protocolType: kind,
      healerId: protocol ? protocol.healerId : null,
    };
    try {
      if (protocol) {
        await update.mutateAsync({ id: protocol.id, payload });
        onClose();
      } else {
        setProtocol(await create.mutateAsync(payload));
      }
    } catch {
      setError("Failed to save. Please try again.");
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      size="lg"
      title={protocol ? "Edit Protocol" : "Add Protocol"}
      description={justCreated ? "Protocol created. Add its chakras and colors below, then close when done." : undefined}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            {justCreated ? "Done" : "Cancel"}
          </Button>
          <Button intent="primary" type="submit" form={formId} loading={create.isPending || update.isPending}>
            {protocol ? "Save Changes" : "Add Protocol"}
          </Button>
        </>
      }
    >
      <Form id={formId} onSubmit={submit}>
        <TextField label="Protocol/Technique Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Grid columns={2} gap="md">
          <TextField label="Book" required placeholder="e.g. Advanced Pranic Healing" value={book} onChange={(e) => setBook(e.target.value)} />
          <TextField label="Page" required type="number" inputMode="numeric" className="tabular-nums" value={pageNumber} onChange={(e) => setPageNumber(e.target.value)} />
        </Grid>
        <Stack gap="2xs">
          <Text as="span" size="sm" weight="medium">
            Type
          </Text>
          <SegmentedControl
            label="Type"
            value={kind}
            onChange={setKind}
            segments={[
              { value: "PROTOCOL", label: "Protocol" },
              { value: "SUPPLEMENTARY", label: "Supplementary" },
            ]}
          />
          <Text size="xs" tone="muted">
            Only protocols appear in the session form's list.
          </Text>
        </Stack>
        <Grid columns={2} gap="md">
          <TextField label="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
          <TextField label="Chapter" value={chapter} onChange={(e) => setChapter(e.target.value)} />
        </Grid>
        <TextAreaField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        {error && <Banner tone="danger">{error}</Banner>}
      </Form>
      {/* Outside the form, so the chakra editor's buttons never submit the protocol. */}
      {protocol && <ProtocolChakraColors protocolId={protocol.id} currentHealerId={user?.id} isSuperAdmin={isSuperAdmin} rules={rules} />}
    </ResponsiveSheet>
  );
}

function ImportSheet({ onClose, onSubmitted }: { onClose: () => void; onSubmitted: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const submitImport = useSubmitProtocolImport();
  // Blocks a fast double click from sending the same file twice before the button disables.
  const sending = useRef(false);
  const upload = async () => {
    if (!file || sending.current) return;
    sending.current = true;
    try {
      await submitImport.mutateAsync(file);
      onSubmitted();
      onClose();
    } catch {
      // The hook already shows the error toast.
    } finally {
      sending.current = false;
    }
  };
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Import Protocols"
      description="The import runs in the background. You can keep working, and check progress any time in the Imports tab."
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" icon={<Upload />} disabled={!file} loading={submitImport.isPending} onClick={upload}>
            Upload
          </Button>
        </>
      }
    >
      <Text size="sm" tone="muted">
        Upload a .xlsx or .csv file with columns: Protocol/Technique Name, Book, Page, Category, Description, Chapter, Type.
      </Text>
      <Banner tone="info" title="Linking chakras and colors">
        Optionally include Chakras Used, Cleansing Color and Energizing Color columns. Unrecognized chakra and color names are created automatically. This never
        creates or edits a protocol: a row whose name and page don't match an existing protocol is skipped.
      </Banner>
      <TextField label="Spreadsheet file (.xlsx, .csv)" type="file" accept=".xlsx,.csv" className="pt-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
    </ResponsiveSheet>
  );
}

export function ProtocolsTab({ isSuperAdmin, onShowImports }: { isSuperAdmin: boolean; onShowImports: () => void }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  // Search runs on the server: wait for a pause in typing, then start again from page one.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const { data, isLoading, isError, refetch } = useProtocolsPage(query, page, PAGE_SIZE);
  const deleteProtocol = useDeleteProtocol();
  const rules = useRowRules("MASTER_DATA_PROTOCOLS", isSuperAdmin);
  const [sheet, setSheet] = useState<Protocol | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Protocol | null>(null);
  const [showImport, setShowImport] = useState(false);

  const columns: TableColumn<Protocol>[] = [
    { id: "name", header: "Name", phone: "title", width: "30%", cell: (p) => <Text as="span" weight="medium">{p.name}</Text> },
    {
      id: "book",
      header: "Book",
      phone: "subtitle",
      cell: (p) => (
        <Text as="span" size="sm" tone="muted" truncate className="block max-w-64">
          {orDash(p.sourceBook)}
          <Text as="span" size="sm" tone="muted" className="md:hidden">, p.{p.pageNumber}</Text>
        </Text>
      ),
    },
    { id: "page", header: "Page", align: "end", phone: "hidden", cell: (p) => <Text as="span" size="sm" numeric>{p.pageNumber}</Text> },
    {
      id: "type",
      header: "Type",
      cell: (p) => (
        <StatusPill tone={p.protocolType === "PROTOCOL" ? "info" : "neutral"} dot={false}>
          {p.protocolType === "PROTOCOL" ? "Protocol" : "Supplementary"}
        </StatusPill>
      ),
    },
    { id: "category", header: "Category", cell: (p) => <Text as="span" size="sm" tone="muted">{orDash(p.category)}</Text> },
    { id: "source", header: "Source", phone: "trailing", cell: (p) => <SourcePill healerId={p.healerId} /> },
  ];

  return (
    <Stack gap="md">
      <Text size="sm" tone="muted">
        The protocol catalog. Only "Protocol" type entries appear in the session form's list.
      </Text>
      <Toolbar>
        <SearchField label="Search protocols" placeholder="Search by name, book, or chapter…" value={search} onChange={setSearch} className="max-w-md" />
        <Inline gap="xs" className="ml-auto">
          {rules.canImport && (
            <Button icon={<Upload />} onClick={() => setShowImport(true)}>
              Import
            </Button>
          )}
          <UnlockControl elevation={rules.elevation} isSuperAdmin={isSuperAdmin} />
          {rules.canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
              Add Protocol
            </Button>
          )}
        </Inline>
      </Toolbar>
      <ResponsiveTable
        label="Protocols"
        columns={columns}
        rows={data?.content ?? []}
        rowKey={(p) => p.id}
        loading={isLoading}
        error={isError ? "Failed to load protocols." : undefined}
        onRetry={() => refetch()}
        empty={<EmptyState compact icon={<BookOpen />} title={query ? `No protocols match "${query}".` : "No protocols found."} />}
        rowActions={(p) => (
          <RowControls name={p.name} healerId={p.healerId} rules={rules} deleting={deleteProtocol.isPending} onEdit={() => setSheet(p)} onDelete={() => setDeleteTarget(p)} />
        )}
      />
      {data && <Pagination label="Protocol pages" page={page} pageSize={PAGE_SIZE} total={data.totalElements} onPageChange={setPage} />}

      {sheet !== null && <ProtocolSheet initial={sheet === "new" ? undefined : sheet} isSuperAdmin={isSuperAdmin} rules={rules} onClose={() => setSheet(null)} />}
      {showImport && <ImportSheet onClose={() => setShowImport(false)} onSubmitted={onShowImports} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete protocol?"
        description={deleteTarget ? `"${deleteTarget.name}" will be removed.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={deleteProtocol.isPending}
        onConfirm={() => deleteTarget && deleteProtocol.mutate(deleteTarget.id, { onSettled: () => setDeleteTarget(null) })}
      />
    </Stack>
  );
}
