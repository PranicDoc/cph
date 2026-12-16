import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";

const REMEMBERED_EMAIL_KEY = "rememberedEmail";

export type SignInValues = { email: string; password: string; rememberMe: boolean };

function readRememberedEmail() {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

/** Email-and-password and Google sign-in, with "remember me" kept on this device. */
export function useSignIn() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { login } = useAuth();
  const [error, setError] = useState("");
  const rememberedEmail = readRememberedEmail();

  return {
    error,
    defaultValues: { email: rememberedEmail, password: "", rememberMe: !!rememberedEmail } satisfies SignInValues,
    async signIn(values: SignInValues) {
      setError("");
      try {
        const res = await api.post("/api/v1/auth/login", { email: values.email, password: values.password });
        try {
          if (values.rememberMe) localStorage.setItem(REMEMBERED_EMAIL_KEY, values.email);
          else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        } catch {
          // storage unavailable: nothing to remember
        }
        login(res.data);
        queryClient.clear();
        navigate("/");
      } catch (err) {
        setError(extractDetail(err) ?? "Sign-in isn't working right now. Please try again in a moment.");
      }
    },
    signInWithGoogle() {
      window.location.href = "/cph/oauth2/authorization/google";
    },
  };
}
