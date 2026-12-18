import { AuthLogo } from "../components/AuthLogo";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm } from "@tanstack/react-form";
import { Link, useNavigate, Navigate } from "react-router-dom";
import api from "../lib/axios";
import { DynamicFormEngine } from "../components/DynamicFormEngine";
import { loginSchema } from "./schemas/AuthSchema";
import { useAuth } from "../context/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { extractDetail } from "../lib/utils";
import { Button } from "@/components/ui/button";
import { useUiVersion } from "../ui-version";
import { BrandMark } from "../ui-new/components/BrandMark";
import { LanguageSwitcher } from "../components/language/LanguageSwitcher";
import type { FormSchema } from "../components/DynamicFormEngine";

const FIELD_TEXT: Record<string, { label: string; placeholder?: string }> = {
  email: { label: "email_label", placeholder: "email_placeholder" },
  password: { label: "password_label", placeholder: "password_placeholder" },
  rememberMe: { label: "remember_me" },
};

export default function Login() {
  const { isNewView } = useUiVersion();
  const { t, i18n } = useTranslation("auth", { keyPrefix: "sign_in" });
  // The form's labels in the reader's language; the fields themselves are the shared login schema.
  const schema = useMemo<FormSchema>(
    () =>
      loginSchema.map((section) => ({
        ...section,
        fields: section.fields.map((field) => {
          const text = FIELD_TEXT[field.name];
          if (!text) return field;
          return {
            ...field,
            label: t(text.label),
            ...(text.placeholder ? { placeholder: t(text.placeholder) } : {}),
          };
        }),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relabel when the language changes
    [t, i18n.language],
  );
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { login, isAuthenticated } = useAuth();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const savedEmail = localStorage.getItem("rememberedEmail") || "";

  const loginForm = useForm({
    defaultValues: {
      email: savedEmail,
      password: "",
      rememberMe: !!savedEmail,
    },
    onSubmit: async ({ value }) => {
      setIsSubmitting(true);
      setError("");

      try {
        const res = await api.post("/api/v1/auth/login", {
          email: value.email,
          password: value.password,
        });

        if (value.rememberMe) {
          localStorage.setItem("rememberedEmail", value.email);
        } else {
          localStorage.removeItem("rememberedEmail");
        }

        login(res.data);
        queryClient.clear();
        navigate("/");
      } catch (err: any) {
        const errMsg = extractDetail(err);
        setError(errMsg ?? t("try_later"));
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  const handleGoogleLogin = () => {
    window.location.href =
      '/cph/oauth2/authorization/google';
  };

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="relative min-h-screen bg-background flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="absolute right-4 top-4">
        <LanguageSwitcher />
      </div>
      {!isNewView && (
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <AuthLogo />
        </div>

        <h2 className="mt-6 text-center text-3xl font-extrabold text-text">
          {t("classic_title")}
        </h2>

        <p className="mt-2 text-center text-sm text-text-light">
          {t("or")}{" "}
          <Link
            to="/signup"
            className="font-medium text-primary hover:text-primary-dark"
          >
            {t("create_new_account")}
          </Link>
        </p>
      </div>
      )}

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-card py-8 px-4 shadow sm:rounded-xl sm:px-10 border border-border">
          {isNewView && (
            <div className="mb-6">
              <div className="mb-5 flex items-center gap-2.5">
                <BrandMark size={32} />
                <span className="text-base font-semibold">HealingARK</span>
              </div>
              <h2 className="text-[22px] font-semibold">{t("welcome_back")}</h2>
              <p className="mt-1 text-sm text-text-light">{t("subtitle")}</p>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              loginForm.handleSubmit();
            }}
            className="space-y-6"
          >
            <DynamicFormEngine form={loginForm} schema={schema} />

            {error && (
              <div className="text-danger text-sm bg-danger/10 p-3 rounded-lg border border-danger/20">
                {error}
              </div>
            )}

            <div className="-mt-2 text-right">
              <Link to="/forgot-password" className="text-sm font-medium text-primary hover:text-primary-dark">
                {t("forgot_password")}
              </Link>
            </div>

            <loginForm.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
              children={([canSubmit, isFormSubmitting]) => (
                <Button
                  type="submit"
                  disabled={!canSubmit || isSubmitting || isFormSubmitting}
                  className="w-full py-2.5 h-auto"
                >
                  {isSubmitting ? t("submitting") : t("submit")}
                </Button>
              )}
            />

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>

              <div className="relative flex justify-center text-sm">
                <span className="bg-card px-2 text-text-light">
                  {t("divider")}
                </span>
              </div>
            </div>

            {/* Google Login */}
            <Button
              type="button"
              variant="outline"
              onClick={handleGoogleLogin}
              className="w-full gap-3 py-2.5 h-auto bg-white hover:bg-gray-50"
            >
              <img
                src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                alt="Google"
                className="w-5 h-5"
              />
              <span className="font-medium text-gray-700">
                {t("google")}
              </span>
            </Button>
          </form>
          {isNewView && (
            <p className="mt-6 text-center text-sm text-text-light">
              {t("new_healer")}{" "}
              <Link to="/signup" className="font-semibold text-primary">
                {t("create_account")}
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}