import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useUploadCaseImport } from "@/hooks/useCaseImports";
import { extractDetail } from "@/lib/utils";
import { Button, CheckboxRow, ResponsiveSheet, Text, TextField } from "@/ui-new/ds";

const MAX_BYTES = 10 * 1024 * 1024;

/** Picks the PDF of one old case and sends it to be read. */
export function CaseImportSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const upload = useUploadCaseImport();
  const [file, setFile] = useState<File | null>(null);
  const [agreed, setAgreed] = useState(false);
  const tooLarge = !!file && file.size > MAX_BYTES;

  const close = () => {
    setFile(null);
    setAgreed(false);
    onOpenChange(false);
  };
  const send = () => {
    if (!file) return;
    upload.mutate(file, {
      onSuccess: () => {
        close();
        toast.success("Your PDF is being read. You can check the values in a moment.");
        navigate("/case-imports");
      },
      onError: (error) => toast.error(extractDetail(error) || "Could not upload the PDF", { duration: 6000 }),
    });
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && !upload.isPending && close()}
      title="Import an old case"
      description="Upload a filled-in healing data sheet as a PDF, typed or scanned. One PDF holds one patient and one case. Reading a scan can take a few minutes."
      footer={
        <>
          <Button intent="secondary" onClick={close} disabled={upload.isPending}>
            Cancel
          </Button>
          <Button intent="primary" onClick={send} loading={upload.isPending} disabled={!file || tooLarge || !agreed}>
            Upload and read
          </Button>
        </>
      }
    >
      <TextField
        label="PDF"
        type="file"
        accept="application/pdf,.pdf"
        required
        help="Up to 10 MB."
        error={tooLarge ? "This PDF is larger than 10 MB." : undefined}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <CheckboxRow
        label="The patient agreed to me keeping their record in HealingARK"
        checked={agreed}
        onCheckedChange={setAgreed}
      />
      <Text size="sm" tone="muted">
        You check every value before anything is saved. The patient gets no message, and importing is free.
      </Text>
    </ResponsiveSheet>
  );
}
