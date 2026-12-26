import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/axios";
import { extractDetail, getCookie, setCookie } from "@/lib/utils";
import type { SpringPageResponse } from "@/types/pagination";

export type CertificationLevel = "ACPH" | "CPH" | "CPP" | "NONE";
export type CertificationType = "BASIC" | "ADVANCED" | "PSYCHOTHERAPY";

export interface CertificationTarget {
  level: CertificationLevel;
  basic: number;
  advanced: number;
  psychotherapy: number;
  /** ISO date; only cases closed on or after it count. */
  countFrom: string | null;
}

export interface CertificationOverview {
  /** null until the healer has answered. */
  target: CertificationTarget | null;
  progress: { type: CertificationType | "UNSORTED"; closed: number; inProgress: number }[];
}

export interface CertificationCase {
  caseId: string;
  patientFirstName: string;
  patientLastName: string;
  protocolName: string | null;
  closureDate: string | null;
}

export const CERTIFICATION_TYPES: { type: CertificationType; key: "basic" | "advanced" | "psychotherapy"; label: string }[] = [
  { type: "BASIC", key: "basic", label: "Basic" },
  { type: "ADVANCED", key: "advanced", label: "Advanced" },
  { type: "PSYCHOTHERAPY", key: "psychotherapy", label: "Psychotherapy" },
];

/** Closed cases against the target. Extra cases of one type never fill in for another. */
export function summarise(target: CertificationTarget, progress: CertificationOverview["progress"]) {
  const of = (type: string) => progress.find((p) => p.type === type);
  const rows = CERTIFICATION_TYPES.map(({ type, key, label }) => {
    const goal = target[key];
    const closed = of(type)?.closed ?? 0;
    return { type, label, goal, closed, inProgress: of(type)?.inProgress ?? 0, done: Math.min(closed, goal), extra: Math.max(0, closed - goal) };
  }).filter((row) => row.goal > 0);
  const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const done = sum((row) => row.done);
  const goal = sum((row) => row.goal);
  return { rows, done, goal, left: goal - done, extra: sum((row) => row.extra), reached: done >= goal, unsorted: of("UNSORTED")?.closed ?? 0 };
}

const ENDPOINT = "/api/v1/certification";
const COOKIE = "cert_target";
/** How many days each answer keeps the app from asking the server again. */
const COOKIE_DAYS = { SET: 400, NONE: 30, LATER: 7 };
type Answer = keyof typeof COOKIE_DAYS;

/** This healer's answer in this browser. The cookie only saves the call: the target itself is on the server. */
export function certificationAnswer(healerId: string): Answer | null {
  const [id, answer] = (getCookie(COOKIE) ?? "").split(".");
  return id === healerId && answer in COOKIE_DAYS ? (answer as Answer) : null;
}

export function rememberAnswer(healerId: string, answer: Answer) {
  setCookie(COOKIE, `${healerId}.${answer}`, COOKIE_DAYS[answer]);
}

/** The healer's target and progress. Reading or saving an answered target refreshes the cookie. */
export function useCertification(enabled = true) {
  const { user } = useAuth();
  const healerId = user?.id ?? "";
  return useQuery<CertificationOverview>({
    queryKey: ["certification", healerId],
    queryFn: async () => {
      const { data } = await api.get<CertificationOverview>(ENDPOINT);
      if (data.target) rememberAnswer(healerId, data.target.level === "NONE" ? "NONE" : "SET");
      return data;
    },
    enabled: enabled && healerId !== "",
    staleTime: 60 * 1000,
  });
}

export function useSaveCertificationTarget() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const healerId = user?.id ?? "";
  return useMutation({
    mutationFn: (target: CertificationTarget) => api.put<CertificationOverview>(ENDPOINT, target).then((r) => r.data),
    onSuccess: (data, target) => {
      rememberAnswer(healerId, target.level === "NONE" ? "NONE" : "SET");
      qc.setQueryData(["certification", healerId], data);
      qc.invalidateQueries({ queryKey: ["certification-cases"] });
      toast.success("Certification target saved");
    },
    onError: (e) => toast.error(extractDetail(e) || "Your target wasn't saved. Please try again.", { duration: 5000 }),
  });
}

/** The closed cases behind one count, newest first. */
export function useCertificationCases(type: string, size: number) {
  return useQuery<SpringPageResponse<CertificationCase>>({
    queryKey: ["certification-cases", type, size],
    queryFn: () => api.get(`${ENDPOINT}/cases`, { params: { type, size } }).then((r) => r.data),
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}
