import { useForm } from "@tanstack/react-form";
import { Lock, Phone, User } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { AuthLayout, Banner, Button, Form, TextField } from "@/ui-new/ds";
import { bindText, required } from "../shared/bindField";
import { StatusScreen } from "../shared/StatusScreen";
import { AuthPromise } from "./AuthPromise";
import { useAcceptInvite } from "./useAccountRequests";

const MIN_LENGTH = 6;
const nameRule = required("Enter your full name");
const passwordRule = ({ value }: { value: string }) =>
  !value ? "Choose a password" : value.length < MIN_LENGTH ? `Use at least ${MIN_LENGTH} characters` : undefined;

/** Opened from an invite email: set a name and password to activate the account. */
export default function AcceptInviteScreen() {
  const [params] = useSearchParams();
  const invite = useAcceptInvite(params.get("token"));
  const form = useForm({ defaultValues: { fullName: "", password: "", phone: "" }, onSubmit: ({ value }) => invite.accept(value) });

  if (invite.linkInvalid) return <StatusScreen variant="inviteExpired" />;

  return (
    <AuthLayout title="Set up your account" description="You've been invited to Healing Ark. Finish a few details to start." promise={<AuthPromise />}>
      <Form onSubmit={form.handleSubmit} aria-label="Set up your account">
        <form.Field name="fullName" validators={{ onBlur: nameRule, onSubmit: nameRule }}>
          {(field) => <TextField label="Full name" autoComplete="name" leadingIcon={<User />} required {...bindText(field)} />}
        </form.Field>
        <form.Field name="password" validators={{ onBlur: passwordRule, onSubmit: passwordRule }}>
          {(field) => (
            <TextField
              label="Password"
              type="password"
              autoComplete="new-password"
              leadingIcon={<Lock />}
              help={`At least ${MIN_LENGTH} characters.`}
              required
              {...bindText(field)}
            />
          )}
        </form.Field>
        <form.Field name="phone">
          {(field) => <TextField label="Phone" type="tel" autoComplete="tel" placeholder="Optional" leadingIcon={<Phone />} {...bindText(field)} />}
        </form.Field>
        {invite.error && <Banner tone="danger">{invite.error}</Banner>}
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" size="lg" block loading={submitting}>
              {submitting ? "Activating" : "Activate account"}
            </Button>
          )}
        </form.Subscribe>
      </Form>
    </AuthLayout>
  );
}
