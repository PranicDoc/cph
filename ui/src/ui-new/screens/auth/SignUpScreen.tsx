import { useForm } from "@tanstack/react-form";
import { Mail, MailCheck } from "lucide-react";
import { AuthLayout, Banner, Button, Form, TextField, TextLink } from "@/ui-new/ds";
import { bindText, requiredEmail } from "../shared/bindField";
import { AuthNotice } from "./AuthNotice";
import { AuthPromise } from "./AuthPromise";
import { useSignUp } from "./useAccountRequests";

/** Start a healer account with an email; the rest happens from the verification link. */
export default function SignUpScreen() {
  const request = useSignUp();
  const form = useForm({ defaultValues: { email: "" }, onSubmit: ({ value }) => request.signUp(value.email) });

  return (
    <AuthLayout
      title={request.sent ? "Check your email" : "Create your account"}
      description={request.sent ? undefined : "Start with your email. We'll send a link to finish setting up."}
      promise={<AuthPromise />}
      footer={
        <>
          Already have an account? <TextLink to="/login" weight="semibold">Sign in</TextLink>
        </>
      }
    >
      {request.sent ? (
        <AuthNotice icon={<MailCheck />}>If that address is eligible, we've sent a verification link to continue.</AuthNotice>
      ) : (
        <Form onSubmit={form.handleSubmit} aria-label="Create your account">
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
                {submitting ? "Sending" : "Send verification link"}
              </Button>
            )}
          </form.Subscribe>
        </Form>
      )}
    </AuthLayout>
  );
}
