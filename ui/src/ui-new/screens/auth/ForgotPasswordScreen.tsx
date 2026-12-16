import { useForm } from "@tanstack/react-form";
import { Mail, MailCheck } from "lucide-react";
import { AuthLayout, Banner, Button, Form, LinkButton, Text, TextField, TextLink } from "@/ui-new/ds";
import { bindText, requiredEmail } from "../shared/bindField";
import { AuthNotice } from "./AuthNotice";
import { AuthPromise } from "./AuthPromise";
import { useForgotPassword } from "./useAccountRequests";

/** Ask for a link to choose a new password. */
export default function ForgotPasswordScreen() {
  const request = useForgotPassword();
  const form = useForm({ defaultValues: { email: "" }, onSubmit: ({ value }) => request.send(value.email) });

  return (
    <AuthLayout
      title={request.sent ? "Check your email" : "Forgot your password?"}
      description={request.sent ? undefined : "We'll email you a link to choose a new one."}
      promise={<AuthPromise />}
      footer={!request.sent && <TextLink to="/login" weight="semibold">Back to sign in</TextLink>}
    >
      {request.sent ? (
        <AuthNotice icon={<MailCheck />} action={<LinkButton to="/login" intent="secondary">Back to sign in</LinkButton>}>
          If that address belongs to an account, we've sent a link to reset your password. It works once and expires in
          30 minutes.
        </AuthNotice>
      ) : (
        <Form onSubmit={form.handleSubmit} aria-label="Send reset link">
          <form.Field name="email" validators={{ onBlur: requiredEmail, onSubmit: requiredEmail }}>
            {(field) => (
              <TextField
                label="Email address"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                leadingIcon={<Mail />}
                required
                {...bindText(field)}
              />
            )}
          </form.Field>
          {request.error && <Banner tone="danger">{request.error}</Banner>}
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <Button type="submit" size="lg" block loading={submitting}>
                {submitting ? "Sending" : "Send reset link"}
              </Button>
            )}
          </form.Subscribe>
          <Text size="sm" tone="muted">
            Use the email you registered with.
          </Text>
        </Form>
      )}
    </AuthLayout>
  );
}
