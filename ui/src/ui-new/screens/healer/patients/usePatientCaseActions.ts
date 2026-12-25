import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { usePatient, type ComputedPatient } from "@/context/PatientContext";
import { useCreditAccount } from "@/hooks/useCreditAccount";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import type { FeedbackLinkTarget } from "../feedback/FeedbackLinkSheet";

type HttpError = { response?: { status?: number } };
const isPaymentRequired = (err: unknown) => (err as HttpError)?.response?.status === 402;

/**
 * Everything a healer can do to a patient's case from the directory: open, start (which spends a
 * credit), complete, generate the PDF, record feedback, see the summary, edit and delete. The
 * screen renders; this hook owns the requests, the confirmations and the "buy credits, then retry"
 * loop, so the same rules hold wherever a patient row appears.
 */
export function usePatientCaseActions() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { selectPatient } = usePatient();

  const { data: creditAccount } = useCreditAccount();
  const creditsLeft = creditAccount ? creditAccount.free_balance + creditAccount.paid_balance : null;
  const outOfCredits = creditsLeft !== null && creditsLeft <= 0;

  // What to repeat once the healer buys credits; null means the upgrade dialog is closed.
  const [upgradeRetry, setUpgradeRetry] = useState<(() => void) | null>(null);
  const askToUpgrade = (retry: () => void) => setUpgradeRetry(() => retry);

  // Starting a locked case spends a credit; the healer can turn the confirmation off.
  const skipStartKey = `unlockCase.skipConfirm.${user?.id ?? ""}`;
  const [startTarget, setStartTarget] = useState<ComputedPatient | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ComputedPatient | null>(null);
  const [feedbackLinkTarget, setFeedbackLinkTarget] = useState<FeedbackLinkTarget | null>(null);
  const closeFeedbackLink = useCallback(() => setFeedbackLinkTarget(null), []);
  const [pdfPending, setPdfPending] = useState<ReadonlySet<string>>(() => new Set());

  const openCase = (patient: ComputedPatient) => {
    selectPatient(patient.id);
    navigate(`/session/${patient.healingCaseId}`);
  };

  const startCase = useMutation({
    mutationFn: (patient: ComputedPatient) => api.post(`/api/v1/cases/${patient.healingCaseId}/unlock`),
    onSuccess: (_data, patient) => {
      setStartTarget(null);
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      queryClient.invalidateQueries({ queryKey: ["credit-account"] });
      openCase(patient);
    },
    onError: (err, patient) => {
      setStartTarget(null);
      if (isPaymentRequired(err)) {
        queryClient.invalidateQueries({ queryKey: ["credit-account"] });
        askToUpgrade(() => startCase.mutate(patient));
      } else {
        toast.error(extractDetail(err) || "Failed to start the case", { duration: 5000 });
      }
    },
  });

  const deletePatient = useMutation({
    mutationFn: (patient: ComputedPatient) => api.delete(`/api/v1/patients/${patient.id}`),
    onSuccess: () => {
      toast.success("Patient deleted");
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["patients"] });
    },
    onError: (err) => {
      toast.error(extractDetail(err) || "Could not delete the patient");
      setDeleteTarget(null);
    },
  });

  const generatePdf = useMutation({
    mutationKey: ["generate-pdf"],
    mutationFn: (healingCaseId: string) => api.post("/api/v1/cases/generate-pdf", null, { params: { healingCaseId } }),
    onSuccess: () => toast.success("PDF queued successfully"),
    onError: (err, healingCaseId) => {
      if (isPaymentRequired(err)) askToUpgrade(() => generatePdf.mutate(healingCaseId));
      else toast.error(extractDetail(err) || "Failed to generate PDF", { duration: 5000 });
    },
  });

  const requestStart = (patient: ComputedPatient) => {
    let skip = false;
    try {
      skip = localStorage.getItem(skipStartKey) === "true";
    } catch {
      // storage unavailable: ask
    }
    if (skip) startCase.mutate(patient);
    else setStartTarget(patient);
  };

  return {
    creditsLeft,
    outOfCredits,

    /** Clicking a patient: open the case, or start it first when it is locked. */
    open(patient: ComputedPatient) {
      if (!patient.healingCaseId) return;
      if (patient.status === "LOCKED") {
        if (outOfCredits) askToUpgrade(() => requestStart(patient));
        else requestStart(patient);
        return;
      }
      openCase(patient);
    },
    complete: (patient: ComputedPatient) => navigate(`/cases/${patient.healingCaseId}/close`, { state: { patient } }),
    feedback: (patient: ComputedPatient) =>
      navigate(`/cases/${patient.healingCaseId}/feedback`, { state: { patientName: patient.fullName } }),
    /** Final feedback is asked once the case is closed; until then it is about the latest session. */
    shareFeedback: {
      target: feedbackLinkTarget,
      ask: (patient: ComputedPatient) =>
        setFeedbackLinkTarget({
          caseId: patient.healingCaseId,
          patientName: patient.fullName,
          isFinal: patient.status === "CLOSED",
        }),
      close: closeFeedbackLink,
    },
    summary: (patient: ComputedPatient) => navigate(`/cases/${patient.healingCaseId}/summary`),
    edit: (patient: ComputedPatient) => navigate(`/patients/${patient.id}/edit`),

    isGeneratingPdf: (patient: ComputedPatient) => pdfPending.has(patient.healingCaseId),
    generatePdf(patient: ComputedPatient) {
      const id = patient.healingCaseId;
      if (pdfPending.has(id)) return;
      setPdfPending((prev) => new Set(prev).add(id));
      generatePdf.mutate(id, {
        onSettled: () =>
          setPdfPending((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          }),
      });
    },
    isStarting: (patient: ComputedPatient) => startCase.isPending && startCase.variables?.id === patient.id,

    start: {
      target: startTarget,
      pending: startCase.isPending,
      cancel: () => setStartTarget(null),
      confirm(dontAskAgain: boolean) {
        if (!startTarget) return;
        if (dontAskAgain) {
          try {
            localStorage.setItem(skipStartKey, "true");
          } catch {
            // storage unavailable: the question shows again next time
          }
        }
        startCase.mutate(startTarget);
      },
    },

    remove: {
      target: deleteTarget,
      pending: deletePatient.isPending,
      ask: (patient: ComputedPatient) => setDeleteTarget(patient),
      cancel: () => setDeleteTarget(null),
      confirm: () => deleteTarget && deletePatient.mutate(deleteTarget),
    },

    upgrade: {
      open: upgradeRetry !== null,
      ownerId: user?.id ?? "",
      close: () => setUpgradeRetry(null),
      retry() {
        const retry = upgradeRetry;
        setUpgradeRetry(null);
        queryClient.invalidateQueries({ queryKey: ["credit-account"] });
        queryClient.invalidateQueries({ queryKey: ["patients"] });
        retry?.();
      },
    },
  };
}

export type PatientCaseActions = ReturnType<typeof usePatientCaseActions>;
