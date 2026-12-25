import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import { Button, CopyField, LinkButton, ResponsiveSheet } from "@/ui-new/ds";

/** The case to ask feedback for; null keeps the sheet closed. */
export interface FeedbackLinkTarget {
  caseId: string;
  patientName: string;
  isFinal: boolean;
}

interface FeedbackLink {
  url: string;
  message: string;
  whatsappNumber: string | null;
  expiresAt: string;
}

/** Opens the patient's chat with the message typed in, or asks the healer to pick a chat. */
const whatsappUrl = (link: FeedbackLink) =>
  `https://wa.me/${(link.whatsappNumber ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(link.message)}`;

/**
 * The patient's feedback link, for the healer to send from their own WhatsApp or copy.
 * If the link can't be made, the sheet closes and says why.
 */
export function FeedbackLinkSheet({ target, onClose }: { target: FeedbackLinkTarget | null; onClose: () => void }) {
  const [link, setLink] = useState<FeedbackLink | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLink(null);
    api
      .post<FeedbackLink>(`/api/v1/cases/${target.caseId}/feedback-link`, null, { params: { isFinal: target.isFinal } })
      .then((res) => !cancelled && setLink(res.data))
      .catch((err) => {
        if (cancelled) return;
        onClose();
        toast.error(extractDetail(err) || "Could not get the feedback link", { duration: 5000 });
      });
    return () => {
      cancelled = true;
    };
  }, [target, onClose]);

  return (
    <ResponsiveSheet
      open={!!target}
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      title={target?.isFinal ? "Final feedback link" : "Feedback link"}
      description={`Send this to ${target?.patientName || "the patient"} so they can tell you how they feel. It works for 48 hours.`}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Close
          </Button>
          {link && (
            <LinkButton intent="primary" icon={<MessageCircle />} href={whatsappUrl(link)} newTab>
              Send on WhatsApp
            </LinkButton>
          )}
        </>
      }
    >
      <CopyField label="Feedback link" value={link?.url ?? ""} loading={!link} copiedMessage="Link copied to clipboard" />
    </ResponsiveSheet>
  );
}
