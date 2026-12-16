import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { usePatient } from "@/context/PatientContext";
import type { HealingSession } from "@/interfaces";
import { useSessionSummary } from "@/pages/useSessionSummary";
import { LinkButton, PageHeader, Tag } from "@/ui-new/ds";
import { CaseStatusPill } from "../../shared/CaseStatusPill";

/** The patient a case belongs to, its status and where it stands, at the top of every case screen. */
export function CaseHeader({ healingCase, title, actions }: { healingCase: HealingSession; title?: ReactNode; actions?: ReactNode }) {
  const { selectedPatient } = usePatient();
  const { conditions, sessionCount, lastVisit } = useSessionSummary(healingCase);
  const name = selectedPatient ? `${selectedPatient.firstName ?? ""} ${selectedPatient.lastName ?? ""}`.trim() : "";
  const facts = [
    selectedPatient?.age != null && `Age ${selectedPatient.age}`,
    selectedPatient?.gender,
    `Session ${sessionCount}`,
    lastVisit && `Last visit ${lastVisit} ago`,
  ].filter(Boolean);
  const chips = conditions ? conditions.split(" | ").filter(Boolean) : [];

  return (
    <PageHeader
      eyebrow={<LinkButton to="/patients" intent="link" icon={<ArrowLeft />}>Patients</LinkButton>}
      title={title ?? (name || "Case")}
      description={[title && name, ...facts].filter(Boolean).join(" · ")}
      meta={
        <>
          <CaseStatusPill status={healingCase.status} />
          {chips.map((c) => (
            <Tag key={c} tone="neutral">{c}</Tag>
          ))}
        </>
      }
      actions={actions}
    />
  );
}
