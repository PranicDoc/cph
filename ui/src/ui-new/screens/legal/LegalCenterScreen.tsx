import { CheckCircle2, FileSignature, LogOut, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { DocumentTabs } from "@/components/legal/DocumentTabs";
import { useAuth } from "@/context/AuthContext";
import { useAcceptConsent, useOutstandingConsents } from "@/hooks/legal/useOutstandingConsents";
import { formatConsentTypeLabel } from "@/lib/consentLabels";
import { Button, EmptyState, IconTile, Page, PageHeader, PublicFrame, Skeleton, Stack, Surface } from "@/ui-new/ds";
import { StatusScreen } from "@/ui-new/screens/shared/StatusScreen";

/**
 * The legal center: the documents a healer has to accept before using their account, one tab each,
 * each with its reader and I agree. Once nothing is left, it goes on to the dashboard.
 */
export default function LegalCenterScreen() {
  const { data, isLoading, isError, error, refetch } = useOutstandingConsents();
  const accept = useAcceptConsent();
  const { logout } = useAuth();
  const navigate = useNavigate();

  const documents = data ?? [];
  const isEmpty = !isLoading && !isError && documents.length === 0;

  useEffect(() => {
    if (isEmpty) navigate("/", { replace: true });
  }, [isEmpty, navigate]);

  if (isError) {
    return (
      <StatusScreen
        variant="generic"
        title="We couldn't check your account status"
        error={error}
        message={undefined}
        actions={
          <>
            <Button intent="secondary" icon={<RefreshCw />} onClick={() => refetch()} data-testid="legal-center-retry">
              Retry
            </Button>
            <Button intent="secondary" icon={<LogOut />} onClick={() => logout()} data-testid="legal-center-error-logout">
              Logout
            </Button>
          </>
        }
      />
    );
  }

  const signOut = (
    <Button size="sm" intent="ghost" icon={<LogOut />} onClick={() => logout()}>
      Sign out
    </Button>
  );

  if (isLoading) {
    return (
      <PublicFrame actions={signOut}>
        <Page width="default">
          <Stack gap="md" aria-busy="true">
            <Skeleton className="h-8 w-56 rounded-lg" />
            <Skeleton className="h-4 w-96 max-w-full rounded" />
            <Skeleton className="h-[28rem] w-full rounded-2xl" />
          </Stack>
        </Page>
      </PublicFrame>
    );
  }

  if (isEmpty) {
    return (
      <PublicFrame actions={signOut}>
        <Page width="narrow">
          <EmptyState icon={<CheckCircle2 />} title="All caught up" description="You have no outstanding documents. Redirecting you to your dashboard…" />
        </Page>
      </PublicFrame>
    );
  }

  const labels = Object.fromEntries(documents.map((d) => [d.consentType, formatConsentTypeLabel(d.consentType)]));
  const agree = (documentId: string, version: number) => {
    const doc = documents.find((d) => d.id === documentId);
    if (doc) accept.mutate({ consentType: doc.consentType, policyVersion: version });
  };

  return (
    <PublicFrame actions={signOut}>
      <Page width="default">
        <PageHeader
          eyebrow={<IconTile icon={<FileSignature />} size="sm" />}
          title="Legal Center"
          description="Please review and accept the following documents to continue using your account."
        />
        <Surface padding="md">
          {/* Remounts when the outstanding set changes, so the first remaining document opens after an agree. */}
          <DocumentTabs key={documents.map((d) => d.consentType).join("|")} documents={documents} labels={labels} onAgree={agree} />
        </Surface>
      </Page>
    </PublicFrame>
  );
}
