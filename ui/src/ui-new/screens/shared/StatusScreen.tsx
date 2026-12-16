import type { ReactNode } from "react";
import { ArrowLeft, FileQuestion, Mail, ShieldAlert, ShieldX, TriangleAlert } from "lucide-react";
import { extractDetail } from "@/lib/utils";
import { AuthLayout, Button, IconTile, Inline, LinkButton, Stack, StatusPill, Text } from "@/ui-new/ds";

export type StatusVariant = "forbidden" | "expired" | "notFound" | "generic" | "inviteExpired" | "resetExpired";

const CONTACT_HEALER_HREF =
  "mailto:?subject=New%20Feedback%20Link%20Request&body=Hi%2C%20my%20feedback%20link%20has%20expired.%20Could%20you%20please%20send%20me%20a%20new%20one%3F";

const VARIANTS: Record<StatusVariant, { icon: ReactNode; badge: string; title: string; message: string }> = {
  forbidden: {
    icon: <ShieldX />,
    badge: "Access denied",
    title: "You don't have permission",
    message: "You don't have permission to view this page. If you believe this is a mistake, contact an administrator.",
  },
  expired: {
    icon: <ShieldAlert />,
    badge: "Link expired or already used",
    title: "Feedback link unavailable",
    message:
      "This feedback link has either expired or your feedback has already been submitted. If you believe this is an error, please contact your healer directly to request a new link.",
  },
  notFound: {
    icon: <FileQuestion />,
    badge: "Page not found",
    title: "We couldn't find that page",
    message: "The page you're looking for doesn't exist or may have been moved.",
  },
  generic: {
    icon: <TriangleAlert />,
    badge: "Something went wrong",
    title: "Unexpected error",
    message: "Something went wrong. Please try again, or contact support if the problem persists.",
  },
  inviteExpired: {
    icon: <ShieldAlert />,
    badge: "Invite link unavailable",
    title: "This invite link no longer works",
    message: "This invite link has either expired or already been used. Please contact your clinic admin to request a new invite.",
  },
  resetExpired: {
    icon: <ShieldAlert />,
    badge: "Link expired",
    title: "Reset link expired",
    message: "This password reset link is invalid, expired, or already used. Request a new one to continue.",
  },
};

function BackButton() {
  return (
    <Button intent="secondary" icon={<ArrowLeft />} onClick={() => window.history.back()}>
      Go back
    </Button>
  );
}

function PrimaryLink({ to, children }: { to: string; children: ReactNode }) {
  return <LinkButton to={to}>{children}</LinkButton>;
}

function defaultActions(variant: StatusVariant): ReactNode {
  switch (variant) {
    case "forbidden":
    case "notFound":
      return (
        <>
          <BackButton />
          <PrimaryLink to="/">Go to dashboard</PrimaryLink>
        </>
      );
    case "expired":
      return (
        <>
          <BackButton />
          <LinkButton href={CONTACT_HEALER_HREF} icon={<Mail />}>
            Contact healer
          </LinkButton>
        </>
      );
    case "inviteExpired":
      return (
        <>
          <BackButton />
          <PrimaryLink to="/login">Go to sign in</PrimaryLink>
        </>
      );
    case "resetExpired":
      return <PrimaryLink to="/forgot-password">Request a new link</PrimaryLink>;
    default:
      return <BackButton />;
  }
}

/** A full-page status for blocking states: no access, expired links, missing pages, errors. */
export function StatusScreen({
  variant,
  title,
  message,
  error,
  actions,
}: {
  variant: StatusVariant;
  title?: string;
  message?: string;
  /** An API error whose detail replaces the default message. */
  error?: unknown;
  actions?: ReactNode;
}) {
  const config = VARIANTS[variant];
  return (
    <AuthLayout title={title ?? config.title}>
      <Stack gap="md" align="start">
        <Inline gap="sm">
          <IconTile icon={config.icon} tone={variant === "generic" ? "danger" : "warning"} />
          <StatusPill tone="warning">{config.badge}</StatusPill>
        </Inline>
        <Text tone="muted">{message ?? extractDetail(error) ?? config.message}</Text>
        <Inline gap="xs">{actions === undefined ? defaultActions(variant) : actions}</Inline>
      </Stack>
    </AuthLayout>
  );
}
