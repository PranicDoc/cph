import { useForm } from "@tanstack/react-form";
import { Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import {
  AuthLayout,
  Banner,
  Button,
  CheckboxRow,
  Divider,
  Form,
  GoogleIcon,
  Inline,
  TextField,
  TextLink,
} from "@/ui-new/ds";
import { useSignIn } from "./useSignIn";

const firstError = (errors: unknown[]) => (errors.length > 0 ? String(errors[0]) : undefined);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sign in with email and password, or with Google. */
export default function SignInScreen() {
  const { t } = useTranslation("auth", { keyPrefix: "sign_in" });
  const { isAuthenticated } = useAuth();
  const auth = useSignIn();
  const form = useForm({ defaultValues: auth.defaultValues, onSubmit: ({ value }) => auth.signIn(value) });

  if (isAuthenticated) return <Navigate to="/" replace />;

  return (
    <AuthLayout
      title={t("welcome_back")}
      description={t("subtitle")}
      footer={
        <>
          {t("new_healer")} <TextLink to="/signup" weight="semibold">{t("create_account")}</TextLink>
        </>
      }
    >
      <Form onSubmit={form.handleSubmit} aria-label={t("form_label")}>
        <form.Field
          name="email"
          validators={{
            onBlur: ({ value }) => (!value ? t("enter_email") : !EMAIL_PATTERN.test(value) ? t("valid_email") : undefined),
            onSubmit: ({ value }) => (!value ? t("enter_email") : !EMAIL_PATTERN.test(value) ? t("valid_email") : undefined),
          }}
        >
          {(field) => (
            <TextField
              label={t("email")}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder={t("email_example")}
              required
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              error={field.state.meta.isTouched ? firstError(field.state.meta.errors) : undefined}
            />
          )}
        </form.Field>
        <form.Field
          name="password"
          validators={{
            onBlur: ({ value }) => (!value ? t("enter_password") : undefined),
            onSubmit: ({ value }) => (!value ? t("enter_password") : undefined),
          }}
        >
          {(field) => (
            <TextField
              label={t("password_label")}
              type="password"
              autoComplete="current-password"
              placeholder={t("password_hint")}
              required
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              error={field.state.meta.isTouched ? firstError(field.state.meta.errors) : undefined}
            />
          )}
        </form.Field>
        {/* Under the password: keep the email on this device, and the way back in if the password is lost. */}
        <Inline justify="between" wrap={false} className="-mt-1">
          <form.Field name="rememberMe">
            {(field) => <CheckboxRow label={t("remember_email")} checked={field.state.value} onCheckedChange={field.handleChange} />}
          </form.Field>
          <TextLink to="/forgot-password">{t("forgot_password")}</TextLink>
        </Inline>

        {auth.error && <Banner tone="danger">{auth.error}</Banner>}

        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" size="lg" block loading={submitting}>
              {submitting ? t("signing_in") : t("submit")}
            </Button>
          )}
        </form.Subscribe>
      </Form>

      <Divider label={t("divider_lower")} />

      <Inline justify="center" className="w-full">
        <Button intent="secondary" size="lg" block icon={<GoogleIcon className="size-5" />} onClick={auth.signInWithGoogle}>
          {t("google")}
        </Button>
      </Inline>
    </AuthLayout>
  );
}
