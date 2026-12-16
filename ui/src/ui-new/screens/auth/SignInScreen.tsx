import { useForm } from "@tanstack/react-form";
import { Lock, Mail } from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import {
  AuthLayout,
  Banner,
  Button,
  CheckboxRow,
  Divider,
  Form,
  GoogleIcon,
  Heading,
  Inline,
  Stack,
  Text,
  TextField,
  TextLink,
} from "@/ui-new/ds";
import { useSignIn } from "./useSignIn";

const firstError = (errors: unknown[]) => (errors.length > 0 ? String(errors[0]) : undefined);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function BrandPromise() {
  return (
    <Stack gap="md">
      <Heading level={2} size="xl" className="text-white">
        Every session, scan and report in one calm place.
      </Heading>
      <Text className="text-white/80">
        Register patients, record scans and protocols, close cases and send polished reports, from your desk or your
        phone.
      </Text>
    </Stack>
  );
}

/** Sign in with email and password, or with Google. */
export default function SignInScreen() {
  const { isAuthenticated } = useAuth();
  const auth = useSignIn();
  const form = useForm({ defaultValues: auth.defaultValues, onSubmit: ({ value }) => auth.signIn(value) });

  if (isAuthenticated) return <Navigate to="/" replace />;

  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to your healing practice."
      promise={<BrandPromise />}
      footer={
        <>
          New healer? <TextLink to="/signup" weight="semibold">Create an account</TextLink>
        </>
      }
    >
      <Form onSubmit={form.handleSubmit} aria-label="Sign in">
        <form.Field
          name="email"
          validators={{
            onBlur: ({ value }) => (!value ? "Enter your email" : !EMAIL_PATTERN.test(value) ? "Enter a valid email address" : undefined),
            onSubmit: ({ value }) => (!value ? "Enter your email" : !EMAIL_PATTERN.test(value) ? "Enter a valid email address" : undefined),
          }}
        >
          {(field) => (
            <TextField
              label="Email address"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              leadingIcon={<Mail />}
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
            onBlur: ({ value }) => (!value ? "Enter your password" : undefined),
            onSubmit: ({ value }) => (!value ? "Enter your password" : undefined),
          }}
        >
          {(field) => (
            <TextField
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              leadingIcon={<Lock />}
              required
              labelAside={<TextLink to="/forgot-password">Forgot password?</TextLink>}
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              error={field.state.meta.isTouched ? firstError(field.state.meta.errors) : undefined}
            />
          )}
        </form.Field>
        <form.Field name="rememberMe">
          {(field) => <CheckboxRow label="Remember my email on this device" checked={field.state.value} onCheckedChange={field.handleChange} />}
        </form.Field>

        {auth.error && <Banner tone="danger">{auth.error}</Banner>}

        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" size="lg" block loading={submitting}>
              {submitting ? "Signing in" : "Sign in"}
            </Button>
          )}
        </form.Subscribe>
      </Form>

      <Divider label="or" />

      <Inline justify="center" className="w-full">
        <Button intent="secondary" size="lg" block icon={<GoogleIcon className="size-5" />} onClick={auth.signInWithGoogle}>
          Continue with Google
        </Button>
      </Inline>
    </AuthLayout>
  );
}
