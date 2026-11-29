import { useRef, useState, type ReactNode } from "react";
import { CheckCircle2, CreditCard, X } from "lucide-react";
import { useCreditPackages, isBuiltInFreePlan } from "../hooks/useCreditPackages";
import { usePurchasePackage, PaymentRefunding, type PurchasePayload } from "../hooks/usePurchasePackage";
import { useRazorpayCheckoutEnabled } from "../hooks/useRazorpayCheckoutEnabled";
import { useCreditAccount } from "../hooks/useCreditAccount";
import { useTopupPacks } from "../hooks/useTopupPacks";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { formatPlanEnd } from "../lib/validity";
import { cardsFor, hasCycles, lasts, offerMessage, perLabel, rupees, type PlanCard, type ToggleCycle } from "../lib/plans";

interface PlanPickerProps {
  ownerId: string;
  ownerType: string;
  onComplete: () => void;
  onSkip?: () => void;
  /** In a dialog: adds a Close button. */
  onClose?: () => void;
  title?: string;
  intro?: string;
}

type Step = { name: "plans" } | { name: "confirm"; card: PlanCard } | { name: "topup" };

const offerBadge = "self-start rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-bold text-warning";

export function PlanPicker({
  ownerId,
  ownerType,
  onComplete,
  onSkip,
  onClose,
  title = "Choose a plan",
  intro = "Credits let you start new patient cases.",
}: PlanPickerProps) {
  const { data: packages, isLoading, error } = useCreditPackages();
  const { data: account } = useCreditAccount();
  const { data: topups } = useTopupPacks();
  const { mutate: purchase, isPending } = usePurchasePackage();
  const canPayOnline = useRazorpayCheckoutEnabled();
  const [cycle, setCycle] = useState<ToggleCycle>("YEARLY");
  const [step, setStep] = useState<Step>({ name: "plans" });
  const [packId, setPackId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // CR-04: a retry of the same thing reuses its key; anything else gets a new one.
  const attempt = useRef<{ product: string; key: string } | null>(null);

  const buy = (product: string, what: Pick<PurchasePayload, "packageId" | "billingCycle" | "topupPackId">) => {
    if (attempt.current?.product !== product) attempt.current = { product, key: crypto.randomUUID() };
    setBusyId(product);
    purchase(
      { ...what, ownerType, ownerId, idempotencyKey: attempt.current.key },
      {
        onSuccess: () => {
          attempt.current = null;
          onComplete();
        },
        onError: (e) => {
          // The key is kept for a retry, except after a refund: that order is finished.
          if (e instanceof PaymentRefunding) attempt.current = null;
          setBusyId(null);
        },
      }
    );
  };

  const buyPlan = ({ pkg, price }: PlanCard) =>
    buy(`${pkg.id}:${price.billing_cycle}`, {
      packageId: pkg.id,
      ...(price.billing_cycle === "ONE_TIME" ? {} : { billingCycle: price.billing_cycle }),
    });

  const needsOnlinePayment = (paise: number) => paise > 0 && !canPayOnline;
  const isCurrent = ({ pkg, price }: PlanCard) =>
    !!account?.plan_tier
    && pkg.name.toUpperCase() === account.plan_tier.toUpperCase()
    && (!account.plan_cycle || price.billing_cycle === account.plan_cycle);

  const select = (card: PlanCard) => {
    if (isCurrent(card)) return;
    // Only the built-in FREE plan needs no purchase; a free trial is claimed like any other.
    if (isBuiltInFreePlan(card.pkg)) onComplete();
    else if (card.price.price_paise === 0) buyPlan(card);
    else setStep({ name: "confirm", card });
  };

  const frame = (heading: string, sub: string, body: ReactNode, footer?: ReactNode) => (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start justify-between gap-3 p-5 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-primary-dark">
            <CreditCard className="h-5 w-5 text-primary" />
            {heading}
          </h2>
          <p className="mt-1 text-sm text-text-light">{sub}</p>
        </div>
        {onClose && (
          <Button variant="outline" size="icon" aria-label="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">{body}</div>
      {footer && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">{footer}</footer>}
    </div>
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12 text-center text-text-light">
        <p>Failed to load plans. Please try again.</p>
        {onSkip && (
          <Button variant="link" onClick={onSkip} className="mt-4 h-auto p-0 text-sm font-normal text-current underline">
            Skip for now
          </Button>
        )}
      </div>
    );
  }

  if (step.name === "confirm") {
    const { card } = step;
    const message = offerMessage(card.price);
    const id = `${card.pkg.id}:${card.price.billing_cycle}`;
    const period = card.price.billing_cycle === "ONE_TIME" ? "" : card.price.billing_cycle === "YEARLY" ? ", yearly" : ", monthly";
    return frame(
      `${card.pkg.name}${period}`,
      `${card.price.credits} credits`,
      <>
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <span>Pay today</span>
            <span className="text-2xl font-bold tabular-nums">{rupees(card.price.price_paise)}</span>
          </div>
          {message && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">{message}</p>}
          <div className="flex justify-between border-t border-border pt-3 text-sm">
            <span className="text-text-light">Lasts</span>
            <span className="font-semibold">{lasts(card)}</span>
          </div>
        </div>
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">
          This is a one-time payment. To continue after the plan ends, buy it again. Unused plan credits don't carry over.
        </p>
        <p className="text-xs text-text-light">
          If payment succeeds but your credits can't be added, we refund the payment in full automatically.
        </p>
      </>,
      <>
        <Button variant="outline" disabled={isPending} onClick={() => setStep({ name: "plans" })}>Back</Button>
        <Button disabled={isPending} onClick={() => buyPlan(card)}>
          {busyId === id && isPending ? "Processing…" : `Pay ${rupees(card.price.price_paise)}`}
        </Button>
      </>
    );
  }

  if (step.name === "topup") {
    const packs = topups?.packs ?? [];
    const chosen = packs.find((p) => p.id === packId) ?? packs[0];
    return frame(
      "Top up credits",
      "Extra credits on your current plan.",
      <>
        <p className="rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">
          These credits end with your plan{account?.plan_expires_at ? ` on ${formatPlanEnd(account.plan_expires_at)}` : ""}.
          They don't carry over, even if you buy the plan again.
        </p>
        {packs.length === 0 && <p className="text-text-light">No top-up packs are on sale right now.</p>}
        <div className="space-y-2">
          {packs.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={chosen?.id === p.id}
              onClick={() => setPackId(p.id)}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left",
                chosen?.id === p.id ? "border-primary ring-1 ring-primary" : "border-border"
              )}
            >
              <span className="flex flex-col gap-1">
                <span className="font-bold">{p.credits} credits</span>
                {p.offer_tag && <span className={offerBadge}>{p.offer_tag}</span>}
              </span>
              <span className="tabular-nums">
                {p.price_paise < p.list_price_paise && (
                  <span className="mr-2 text-sm text-text-light line-through">{rupees(p.list_price_paise)}</span>
                )}
                <span className="text-xl font-bold">{rupees(p.price_paise)}</span>
              </span>
            </button>
          ))}
        </div>
      </>,
      <>
        <Button variant="outline" disabled={isPending} onClick={() => setStep({ name: "plans" })}>Back to plans</Button>
        {chosen && (
          <Button disabled={isPending || !canPayOnline} onClick={() => buy(`topup:${chosen.id}`, { topupPackId: chosen.id })}>
            {isPending ? "Processing…" : `Pay ${rupees(chosen.price_paise)}`}
          </Button>
        )}
      </>
    );
  }

  const cards = cardsFor(packages ?? [], cycle);
  const paymentNote = cards.some((c) => needsOnlinePayment(c.price.price_paise));
  const canTopUp = !!topups?.eligible && canPayOnline;

  return frame(
    title,
    intro,
    <>
      {account?.plan_expires_at && (
        <p className="text-sm text-text-light">
          Your {account.plan_tier} plan is active until {formatPlanEnd(account.plan_expires_at)}.
        </p>
      )}
      {hasCycles(packages ?? []) && (
        <div className="flex justify-center">
          <div role="group" aria-label="Billing period" className="inline-flex gap-1 rounded-full bg-primary/10 p-1">
            {(["YEARLY", "MONTHLY"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cycle === c}
                onClick={() => setCycle(c)}
                className={cn("min-h-10 rounded-full px-5 text-sm font-semibold", cycle === c && "bg-primary text-white")}
              >
                {c === "YEARLY" ? "Yearly" : "Monthly"}
              </button>
            ))}
          </div>
        </div>
      )}
      {paymentNote && (
        <p className="text-center text-sm text-text-light">
          Online payment isn't available yet. Please contact us to move to a paid plan.
        </p>
      )}
      {cards.length === 0 && (
        <p className="text-center text-text-light">
          {(packages ?? []).length === 0
            ? "You are on our highest plan. Your plan stays active until it ends."
            : "No plans are sold on this billing period. Try the other one."}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const { pkg, price } = card;
          const current = isCurrent(card);
          const unavailable = needsOnlinePayment(price.price_paise);
          const offer = price.price_paise < price.list_price_paise;
          const message = offerMessage(price);
          return (
            <div
              key={`${pkg.id}:${price.billing_cycle}`}
              className={cn(
                "flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-sm",
                current ? "border-primary ring-1 ring-primary" : "border-border"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold leading-tight text-primary-dark">{pkg.name}</p>
                {current && (
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Current
                  </span>
                )}
              </div>
              {price.offer_tag && <span className={offerBadge}>{price.offer_tag}</span>}
              <div>
                {offer && (
                  <p className="text-sm text-text-light">
                    <span className="line-through">{rupees(price.list_price_paise)}</span>{" "}
                    <span className="font-semibold text-success">Save {rupees(price.list_price_paise - price.price_paise)}</span>
                  </p>
                )}
                <p>
                  <span className="text-2xl font-bold tabular-nums">{price.price_paise === 0 ? "Free" : rupees(price.price_paise)}</span>{" "}
                  <span className="text-sm text-text-light">{price.price_paise === 0 ? "" : perLabel(price)}</span>
                </p>
              </div>
              {message && <p className="text-xs font-semibold">{message}</p>}
              <p className="border-t border-border pt-2 text-sm text-text-light">{price.credits} credits</p>
              <div className="flex-1" />
              <Button
                className="w-full"
                disabled={isPending || current || unavailable || !price.purchasable}
                onClick={() => select(card)}
              >
                {busyId === `${pkg.id}:${price.billing_cycle}` && isPending
                  ? "Processing…"
                  : current ? "Current Plan"
                  : unavailable ? "Not available yet"
                  : !price.purchasable ? "Not an upgrade"
                  : price.price_paise === 0 ? (isBuiltInFreePlan(pkg) ? "Get Started Free" : "Start Free Trial")
                  : "Select Plan"}
              </Button>
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-text-light">Unused plan credits don't carry over when you buy a plan again.</p>
    </>,
    <>
      <div>
        <p className="text-sm font-semibold">Need a few more credits?</p>
        <p className="text-xs text-text-light">
          {topups?.eligible ? "Top-up credits end when your current plan ends." : "Top-ups are available on a paid plan."}
        </p>
      </div>
      <div className="flex gap-2">
        {onSkip && <Button variant="outline" onClick={onSkip}>Skip for now</Button>}
        <Button variant="outline" disabled={!canTopUp || isPending} onClick={() => setStep({ name: "topup" })}>
          Top up credits
        </Button>
      </div>
    </>
  );
}
