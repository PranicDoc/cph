import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "../lib/axios";
import { extractDetail } from "../lib/utils";
import { useAuth } from "../context/AuthContext";

/** Profile toggle: label and the note under it. */
export const AUTO_SUBMIT_LABEL = "Automatically submit PDFs for review after they are generated";
export const AUTO_SUBMIT_NOTE =
  "New PDFs, including amendments to cases already in review, are sent to your instructor automatically. Approved cases are never sent automatically: if you edit an approved case, submit it for review yourself.";

/** Shown instead of the password field when a Google-only account edits its email. */
export const GOOGLE_EMAIL_CHANGE_NOTE = "You sign in with Google. Set a password first, then you can change your email.";

/** Whether the edited email differs from the current one (the server ignores letter case). */
export function isEmailChange(draftEmail: string, currentEmail: string): boolean {
  return draftEmail.toLowerCase() !== currentEmail.toLowerCase();
}

/** Shown under the Case review toggle when the healer has no instructor. */
export const NO_INSTRUCTOR_LINE = "No instructor is linked to you yet.";

export interface HealerProfile {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: string;
  healingLevel?: string;
  active: boolean;
  createdAt: string;
  hasPassword: boolean;
  hasGoogleLinked: boolean;
  /** Which web UI the user chose in the profile menu. */
  uiVersion?: "CLASSIC" | "NEW";
  /** Credits the next full-name change costs; 0 when it is free. */
  nextNameChangeCost?: number;
  /** Opt-in: send every newly generated case PDF to the linked instructor automatically. */
  autoSubmitForReview?: boolean;
  /** Whether they get the "what's new" email of a release. */
  releaseEmails?: boolean;
  /** Whether an instructor is linked to this healer. */
  reviewerLinked?: boolean;
}

export function useHealerProfile() {
  return useQuery<HealerProfile>({
    queryKey: ["healer-profile"],
    queryFn: () => api.get("/api/v1/auth/profile").then((r) => r.data),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  return useMutation({
    mutationFn: (body: { fullName: string; email: string; phone?: string; currentPassword?: string }) =>
      api.put<HealerProfile>("/api/v1/auth/profile", body).then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["healer-profile"] });
      qc.invalidateQueries({ queryKey: ["credit-account"] });
      if (user) setUser({ ...user, fullName: data.fullName, email: data.email, phone: data.phone });
      toast.success("Profile updated");
    },
    onError: (e) =>
      toast.error(extractDetail(e) || "Failed to update profile", { duration: 5000 }),
  });
}

export function useUpdateReviewPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (autoSubmitForReview: boolean) =>
      api.put("/api/v1/auth/me/review-preferences", { autoSubmitForReview }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["healer-profile"] }),
    onError: (e) =>
      toast.error(extractDetail(e) || "Failed to update review preference", { duration: 5000 }),
  });
}

export function useUpdateReleaseEmails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put("/api/v1/auth/me/release-emails", { enabled }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["healer-profile"] }),
    onError: (e) => toast.error(extractDetail(e) || "Failed to update your email choice", { duration: 5000 }),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { currentPassword?: string; newPassword: string; confirmPassword: string }) =>
      api.post("/api/v1/auth/change-password", body).then((r) => r.data),
    onError: (e) =>
      toast.error(extractDetail(e) || "Failed to update password", { duration: 5000 }),
  });
}

export function useLinkGoogle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { idToken: string }) =>
      api.post("/api/v1/auth/link-google", body).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["healer-profile"] });
      toast.success("Google account linked");
    },
    onError: (e) =>
      toast.error(extractDetail(e) || "Couldn't link your Google account. Please try again.", { duration: 5000 }),
  });
}

export function useUnlinkGoogle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post("/api/v1/auth/unlink-google").then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["healer-profile"] });
      toast.success("Google account unlinked");
    },
    onError: (e) =>
      toast.error(extractDetail(e) || "Failed to unlink Google account", { duration: 5000 }),
  });
}
