import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useCancelAutoRenew, useSubscription, type Subscription } from "../hooks/useSubscription";
import { rupees } from "../lib/plans";
import { formatPlanEnd } from "../lib/validity";

/** What the auto-renewal is doing, in words. */
function describe(s: Subscription): string {
  const unit = s.billing_cycle === "YEARLY" ? "year" : "month";
  const until = s.period_ends_at ? ` Your plan is active until ${formatPlanEnd(s.period_ends_at)}.` : "";
  switch (s.status) {
    case "ACTIVE":
    case "PENDING":
      return (s.ends_with_discount
        ? `${rupees(s.recurring_amount_paise)} per ${unit} while your discount lasts. Auto-renew then stops.`
        : `${rupees(s.recurring_amount_paise)} is charged every ${unit}.`) + until;
    case "HALTED":
      return `The last renewal payment didn't go through. Cancel to stop further attempts.${until}`;
    default:
      if (s.cancel_reason === "PRICE_CHANGED") {
        return `Auto-renew stopped because the price changed. Subscribe again to continue.${until}`;
      }
      return (s.status === "COMPLETED"
        ? "Auto-renew has finished. You won't be charged again."
        : "Auto-renew is off. You won't be charged again.") + until;
  }
}

/**
 * The healer's auto-renewal, shown on Profile. Renders nothing for someone who has none. Cancelling
 * doesn't depend on any feature flag.
 */
export function AutoRenewCard({ className }: { className: string }) {
  const { data: subscription } = useSubscription();
  const cancel = useCancelAutoRenew();
  const [asking, setAsking] = useState(false);
  if (!subscription) return null;
  const live = ["ACTIVE", "PENDING", "HALTED"].includes(subscription.status);

  return (
    <section className={className}>
      <h2 className="text-sm font-semibold text-primary-dark">Auto-renew</h2>
      <p className="mt-1 text-sm font-semibold">
        {subscription.package_name}, {subscription.billing_cycle === "YEARLY" ? "yearly" : "monthly"}
      </p>
      <p className="mt-1 text-sm text-text-light">{describe(subscription)}</p>
      {live && (
        <Button variant="outline" className="mt-3" disabled={cancel.isPending} onClick={() => setAsking(true)}>
          Cancel auto-renew
        </Button>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Cancel auto-renew?"
        description="You won't be charged again. Your plan stays active until the period you paid for ends."
        confirmLabel="Cancel auto-renew"
        destructive
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate(undefined, { onSettled: () => setAsking(false) })}
      />
    </section>
  );
}
