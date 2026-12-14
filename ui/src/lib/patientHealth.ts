import type { TreatmentStep } from "../interfaces";
import { type ChiefComplaintRow, chiefComplaintsPayload, emptyComplaintRow } from "./chiefComplaints";

/** What a patient registering through a link fills in about their health, before signing the declaration. */
export type HealthValues = {
  chiefComplaints: ChiefComplaintRow[];
  symptoms: any[];
  medications: any[];
  basicBookPg: string;
  advancedBookPg: string;
  psychotherapyPg: string;
  labFindings: File[];
  complementaryDetails: string;
  infectiousDetails: string;
  healingDetails: {
    protocolName: string;
    bookReference: string;
    detailedProtocol: string;
    treatmentSteps: TreatmentStep[];
  };
};

export const emptyHealthValues = (): HealthValues => ({
  chiefComplaints: [emptyComplaintRow()],
  symptoms: [],
  medications: [],
  basicBookPg: "",
  advancedBookPg: "",
  psychotherapyPg: "",
  labFindings: [],
  complementaryDetails: "",
  infectiousDetails: "",
  healingDetails: { protocolName: "", bookReference: "", detailedProtocol: "", treatmentSteps: [] },
});

/** The multipart body of PATCH /api/v1/cases/self-service. */
export function healthFormData(value: HealthValues, caseId: string) {
  const { labFindings, medications, chiefComplaints, ...rest } = value;
  const payload = {
    ...rest,
    chiefComplaints: chiefComplaintsPayload(chiefComplaints),
    // Omit the key when the patient added no medications: the server reads [] as "clear existing".
    ...(medications.length > 0 ? { medications } : {}),
    healingCaseId: caseId,
    complementaryTreatments: !!value.complementaryDetails,
    infectiousIllness: !!value.infectiousDetails,
  };
  const formData = new FormData();
  formData.append("data", new Blob([JSON.stringify(payload)], { type: "application/json" }));
  labFindings.forEach((f) => formData.append("labFindings", f));
  return formData;
}
