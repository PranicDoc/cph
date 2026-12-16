import { useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import { Button, CopyField, ResponsiveSheet } from "@/ui-new/ds";

/**
 * Makes a fresh self-registration link each time it opens, for the healer to send to a patient.
 * If the link can't be made, the sheet closes and says why.
 */
export function SelfRegistrationLinkSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [link, setLink] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLink("");
    api
      .get<{ link: string }>("/api/v1/patients/generate-link")
      .then((res) => !cancelled && setLink(res.data.link))
      .catch((err) => {
        if (cancelled) return;
        onOpenChange(false);
        toast.error(extractDetail(err) || "Failed to generate registration link", { duration: 5000 });
      });
    return () => {
      cancelled = true;
    };
  }, [open, onOpenChange]);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title="Self-registration link"
      description="Send this to the patient so they can fill in their own details. It works for 30 minutes."
      footer={
        <Button intent="secondary" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <CopyField label="Registration link" value={link} loading={!link} copiedMessage="Link copied to clipboard" />
    </ResponsiveSheet>
  );
}
