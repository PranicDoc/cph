import { useCreditAccount } from "@/hooks/useCreditAccount";
import type { useSessionPage } from "@/hooks/useSessionPage";
import { ConfirmDialog } from "@/ui-new/ds";

type Dialogs = ReturnType<typeof useSessionPage>["dialogs"];

/** Asks before the first new session of an imported case, since it spends a credit. */
function CreditDialog({ dialogs }: { dialogs: Dialogs }) {
  const { data: account } = useCreditAccount();
  const left = account ? account.free_balance + account.paid_balance : null;
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && dialogs.keepCredit()}
      title="Use 1 credit for this case?"
      description={`This case was imported for free. Adding new sessions uses 1 credit, once for the whole case.${left === null ? "" : ` You have ${left} left.`}`}
      confirmLabel="Use 1 credit and continue"
      loading={dialogs.confirming}
      onConfirm={dialogs.useCredit}
    />
  );
}

/** What the case page asks before it deletes a session or spends a credit, in both looks. */
export function SessionDialogs({ dialogs }: { dialogs: Dialogs }) {
  return (
    <>
      {dialogs.askingForCredit && <CreditDialog dialogs={dialogs} />}
      <ConfirmDialog
        open={!!dialogs.sessionToDelete}
        onOpenChange={(open) => !open && dialogs.keepSession()}
        title={`Delete session ${dialogs.sessionToDelete?.sessionNumber ?? ""}`.trim() + "?"}
        description="Its scans, protocol and feedback are removed permanently. This can't be undone."
        confirmLabel="Delete session"
        destructive
        loading={dialogs.confirming}
        onConfirm={dialogs.deleteSession}
      />
    </>
  );
}
