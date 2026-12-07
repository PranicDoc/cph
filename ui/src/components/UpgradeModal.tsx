import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PlanPicker } from "./PlanPicker";
import { LegacyUpgradeModal } from "./LegacyUpgradeModal";
import { useRazorpayCheckoutEnabled } from "../hooks/useRazorpayCheckoutEnabled";

interface UpgradeModalProps {
  isOpen: boolean;
  ownerId: string;
  ownerType: string;
  onClose: () => void;
  /** Repeats what ran out of credits, once credits are bought. */
  onRetry: () => void;
}

function CheckoutUpgradeModal({ isOpen, ownerId, ownerType, onClose, onRetry }: UpgradeModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="w-full sm:max-w-3xl gap-0 rounded-t-2xl sm:rounded-2xl max-h-[92vh] flex flex-col p-0 overflow-hidden max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full"
      >
        <DialogTitle className="sr-only">Upgrade your plan</DialogTitle>
        <PlanPicker
          ownerId={ownerId}
          ownerType={ownerType}
          title="Upgrade your plan"
          intro="You've run out of credits. Choose a plan or top up to keep starting new cases."
          onClose={onClose}
          onComplete={() => {
            onClose();
            onRetry();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Flag off: today's upgrade modal. Flag on: the checkout plan picker in a dialog. */
export function UpgradeModal(props: UpgradeModalProps) {
  const checkout = useRazorpayCheckoutEnabled();
  return checkout ? <CheckoutUpgradeModal {...props} /> : <LegacyUpgradeModal {...props} />;
}
