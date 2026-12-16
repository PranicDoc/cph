import { useForm } from "@tanstack/react-form";
import { Lock, ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { AuthLayout, Banner, Button, Form, LinkButton, TextField } from "@/ui-new/ds";
import { bindText } from "../shared/bindField";
import { StatusScreen } from "../shared/StatusScreen";
import { AuthNotice } from "./AuthNotice";
import { AuthPromise } from "./AuthPromise";
import { useResetPassword } from "./useAccountRequests";

const MIN_LENGTH = 8;
const newPasswordRule = ({ value }: { value: string }) =>
  !value ? "Enter a new password" : value.length < MIN_LENGTH ? `Use at least ${MIN_LENGTH} characters` : undefined;

/** Opened from the reset email; the token in the link is the only credential. */
export default function ResetPasswordScreen() {
  const [params] = useSearchParams();
  const request = useResetPassword(params.get("token"));
  const form = useForm({
    defaultValues: { newPassword: "", confirmPassword: "" },
    onSubmit: ({ value }) => request.reset(value.newPassword, value.confirmPassword),
  });

  if (request.linkInvalid) return <StatusScreen variant="resetExpired" />;

  return (
    <AuthLayout title={request.done ? "Password updated" : "Choose a new password"} promise={<AuthPromise />}>
      {request.done ? (
        <AuthNotice icon={<ShieldCheck />} action={<LinkButton to="/login" block>Go to sign in</LinkButton>}>
          You can now sign in with your new password.
        </AuthNotice>
      ) : (
        <Form onSubmit={form.handleSubmit} aria-label="Choose a new password">
          <form.Field name="newPassword" validators={{ onBlur: newPasswordRule, onSubmit: newPasswordRule }}>
            {(field) => (
              <TextField
                label="New password"
                type="password"
                autoComplete="new-password"
                leadingIcon={<Lock />}
                help={`At least ${MIN_LENGTH} characters.`}
                required
                {...bindText(field)}
              />
            )}
          </form.Field>
          <form.Field
            name="confirmPassword"
            validators={{
              onChangeListenTo: ["newPassword"],
              onBlur: ({ value, fieldApi }) =>
                !value ? "Confirm your new password" : value !== fieldApi.form.getFieldValue("newPassword") ? "Passwords do not match" : undefined,
              onSubmit: ({ value, fieldApi }) =>
                !value ? "Confirm your new password" : value !== fieldApi.form.getFieldValue("newPassword") ? "Passwords do not match" : undefined,
            }}
          >
            {(field) => (
              <TextField label="Confirm new password" type="password" autoComplete="new-password" leadingIcon={<Lock />} required {...bindText(field)} />
            )}
          </form.Field>
          {request.error && <Banner tone="danger">{request.error}</Banner>}
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <Button type="submit" size="lg" block loading={submitting}>
                {submitting ? "Saving" : "Update password"}
              </Button>
            )}
          </form.Subscribe>
        </Form>
      )}
    </AuthLayout>
  );
}
