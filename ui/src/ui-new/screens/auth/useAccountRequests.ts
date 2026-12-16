import axios from "axios";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";

type Outcome = "idle" | "done" | "linkInvalid";

/** Shared state for a one-shot account request: the outcome and an error line. */
function useRequestState() {
  const [outcome, setOutcome] = useState<Outcome>("idle");
  const [error, setError] = useState("");
  return { outcome, setOutcome, error, setError };
}

const isUnauthorized = (err: unknown) => axios.isAxiosError(err) && err.response?.status === 401;

/** Ask for a password reset email. The answer is the same whether or not the address has an account. */
export function useForgotPassword() {
  const s = useRequestState();
  return {
    sent: s.outcome === "done",
    error: s.error,
    send: async (email: string) => {
      s.setError("");
      try {
        await api.post("/api/v1/auth/forgot-password", { email });
        s.setOutcome("done");
      } catch (err) {
        s.setError(extractDetail(err) ?? "Something went wrong. Please try again.");
      }
    },
  };
}

/** Set a new password with the token from the reset email. */
export function useResetPassword(token: string | null) {
  const s = useRequestState();
  return {
    done: s.outcome === "done",
    linkInvalid: !token || s.outcome === "linkInvalid",
    error: s.error,
    reset: async (newPassword: string, confirmPassword: string) => {
      s.setError("");
      try {
        await api.post("/api/v1/auth/reset-password", { token, newPassword, confirmPassword });
        s.setOutcome("done");
      } catch (err) {
        if (isUnauthorized(err)) s.setOutcome("linkInvalid");
        else s.setError(extractDetail(err) ?? "Could not reset the password. Please try again.");
      }
    },
  };
}

/** Start sign-up: the server emails a verification link if the address may join. */
export function useSignUp() {
  const s = useRequestState();
  return {
    sent: s.outcome === "done",
    error: s.error,
    signUp: async (email: string) => {
      s.setError("");
      try {
        await api.post("/api/v1/auth/signup", { email });
        s.setOutcome("done");
      } catch (err) {
        s.setError(extractDetail(err) ?? "Something went wrong. Please try again.");
      }
    },
  };
}

export type InviteValues = { fullName: string; password: string; phone: string };

/** Finish an invite: set name and password, then sign in. */
export function useAcceptInvite(token: string | null) {
  const s = useRequestState();
  const navigate = useNavigate();
  const { login } = useAuth();
  return {
    linkInvalid: !token || s.outcome === "linkInvalid",
    error: s.error,
    accept: async (value: InviteValues) => {
      s.setError("");
      try {
        const res = await api.post("/api/v1/auth/accept-invite", value, { params: { token } });
        login(res.data);
        navigate("/");
      } catch (err) {
        if (isUnauthorized(err)) s.setOutcome("linkInvalid");
        else s.setError(extractDetail(err) ?? "Activation failed. Please try again.");
      }
    },
  };
}
