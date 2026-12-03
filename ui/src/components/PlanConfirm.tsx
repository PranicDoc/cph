import { useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAutoRenewEnabled } from "../hooks/useAutoRenewEnabled";
import { useAutoRenewTerms } from "../hooks/useAutoRenewTerms";
import { useCouponQuote } from "../hooks/useCouponQuote";
import { useSubscribe, type SubscribeAttempt } from "../hooks/useSubscribe";
import { PaymentRefunding } from "../hooks/usePurchasePackage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractDetail } from "../lib/utils";
import { AUTOPAY_MAX_PAISE, canAutoRenew, renewalSummary, renewalTerms, type CouponQuote } from "../lib/autoRenew";
import { lasts, offerMessage, rupees, type PlanCard } from "../lib/plans";

interface PlanConfirmProps {
  card: PlanCard;
  /** The picker's dialog layout. */
  frame: (heading: string, sub: string, body: ReactNode, footer?: ReactNode) => ReactNode;
  /** A one-time payment is in progress. */
  paying: boolean;
  onPayOnce: (couponCode?: string) => void;
  onBack: () => void;
  onSubscribed: () => void;
}

export function PlanConfirm({ card, frame, paying, onPayOnce, onBack, onSubscribed }: PlanConfirmProps) {
  const { price, pkg } = card;
  const cycle = price.billing_cycle === "ONE_TIME" ? null : price.billing_cycle;

  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<{ code: string; quote: CouponQuote } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const quote = useCouponQuote();

  const autoRenewAllowed = useAutoRenewEnabled() && cycle !== null;
  const { data: terms } = useAutoRenewTerms(autoRenewAllowed);
  const [wantsAutoRenew, setWantsAutoRenew] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const subscribe = useSubscribe();
  // A retry of the same subscription reuses its key; a different coupon is a different request.
  const attempt = useRef<(SubscribeAttempt & { product: string }) | null>(null);

  const renewal = renewalTerms(price, applied?.quote ?? null);
  const overLimit = Math.max(renewal.firstPaise, renewal.recurringPaise) > AUTOPAY_MAX_PAISE;
  const offerAutoRenew = autoRenewAllowed && !!terms && renewal.firstPaise > 0 && canAutoRenew(price, renewal);
  const autoRenew = offerAutoRenew && wantsAutoRenew;
  const today = applied ? applied.quote.final_price_paise : price.price_paise;
  const busy = paying || subscribe.isPending;
  const message = applied ? "" : offerMessage(price);

  const apply = () => {
    const entered = code.trim().toUpperCase();
    if (!entered) return;
    setCouponError(null);
    quote.mutate(
      { code: entered, packageId: pkg.id, ...(cycle ? { billingCycle: cycle } : {}) },
      {
        onSuccess: (result) => {
          if (result.valid) setApplied({ code: entered, quote: result });
          else setCouponError(result.message ?? "This coupon can't be used");
        },
        onError: (e) => setCouponError(extractDetail(e) || "Couldn't check the coupon. Please try again."),
      }
    );
  };

  const removeCoupon = () => {
    setApplied(null);
    setCode("");
    setCouponError(null);
  };

  const pay = () => {
    if (!autoRenew || !terms || !cycle) {
      onPayOnce(applied?.code);
      return;
    }
    const product = `${pkg.id}:${cycle}:${applied?.code ?? ""}:${terms.policyVersion}`;
    if (attempt.current?.product !== product) {
      attempt.current = { product, key: crypto.randomUUID(), consented: false };
    }
    subscribe.mutate(
      {
        packageId: pkg.id,
        billingCycle: cycle,
        couponCode: applied?.code,
        termsVersion: terms.policyVersion,
        attempt: attempt.current,
      },
      {
        onSuccess: () => {
          attempt.current = null;
          onSubscribed();
        },
        // After a refund that subscription is finished.
        onError: (e) => {
          if (e instanceof PaymentRefunding) attempt.current = null;
        },
      }
    );
  };

  const period = !cycle ? "" : cycle === "YEARLY" ? ", yearly" : ", monthly";

  return frame(
    `${pkg.name}${period}`,
    `${price.credits} credits`,
    <>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        {applied && (
          <>
            <div className="flex justify-between text-sm">
              <span className="text-text-light">Price</span>
              <span className="tabular-nums">{rupees(applied.quote.price_paise)}</span>
            </div>
            <div className="flex justify-between text-sm text-success">
              <span>Coupon {applied.code}</span>
              <span className="tabular-nums">−{rupees(applied.quote.discount_paise)}</span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between gap-3">
          <span>Pay today</span>
          <span className="text-2xl font-bold tabular-nums">{rupees(today)}</span>
        </div>
        {message && !autoRenew && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">{message}</p>}
        <div className="flex justify-between border-t border-border pt-3 text-sm">
          <span className="text-text-light">Lasts</span>
          <span className="font-semibold">{lasts(card)}</span>
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-semibold" htmlFor="coupon-code">Coupon code</label>
        {applied ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
            <span className="font-semibold">{applied.code} applied</span>
            <Button variant="link" className="h-auto p-0" disabled={busy} onClick={removeCoupon}>Remove</Button>
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              apply();
            }}
          >
            <Input
              id="coupon-code"
              value={code}
              maxLength={32}
              autoComplete="off"
              className="uppercase"
              onChange={(e) => {
                setCode(e.target.value);
                setCouponError(null);
              }}
            />
            <Button type="submit" variant="outline" disabled={!code.trim() || quote.isPending || busy}>
              {quote.isPending ? "Checking…" : "Apply"}
            </Button>
          </form>
        )}
        {couponError && <p role="alert" className="text-sm text-destructive">{couponError}</p>}
        {!autoRenew && cycle && (applied?.quote.duration_months ?? 0) > 0 && (
          <p className="text-xs text-text-light">
            The discount also applies if you buy this plan again within {applied?.quote.duration_months} months.
          </p>
        )}
      </div>

      {offerAutoRenew && (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={wantsAutoRenew}
              disabled={busy}
              onChange={(e) => setWantsAutoRenew(e.target.checked)}
            />
            <span>
              <span className="font-semibold">Renew automatically</span>
              <span className="block text-sm text-text-light">{renewalSummary(cycle!, renewal)}</span>
            </span>
          </label>
          {autoRenew && (
            <>
              <details className="rounded-lg border border-border px-3 py-2">
                <summary className="cursor-pointer text-sm font-semibold">
                  Read the auto-renewal terms (version {terms.policyVersion})
                </summary>
                <div className="prose prose-sm mt-2 max-h-48 max-w-none overflow-y-auto text-text">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{terms.content ?? ""}</ReactMarkdown>
                </div>
              </details>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4"
                  checked={agreed}
                  disabled={busy}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span>
                  I agree to the auto-renewal terms. I understand the price may be revised quarterly, half-yearly or
                  yearly. If it changes, auto-renew stops, I'm told by email, and I subscribe again at the new price.
                </span>
              </label>
            </>
          )}
        </div>
      )}
      {autoRenewAllowed && overLimit && (
        <p className="text-sm text-text-light">
          Auto-renew isn't available above {rupees(AUTOPAY_MAX_PAISE)} per payment.
        </p>
      )}

      <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">
        {autoRenew
          ? "Cancel any time from your profile. Your plan stays active until the period you paid for ends. Unused plan credits don't carry over at renewal."
          : "This is a one-time payment. To continue after the plan ends, buy it again. Unused plan credits don't carry over."}
      </p>
      <p className="text-xs text-text-light">
        If payment succeeds but your credits can't be added, we refund the payment in full automatically.
      </p>
    </>,
    <>
      <Button variant="outline" disabled={busy} onClick={onBack}>Back</Button>
      <Button disabled={busy || quote.isPending || (autoRenew && !agreed)} onClick={pay}>
        {busy ? "Processing…" : autoRenew ? `Subscribe · ${rupees(today)}` : `Pay ${rupees(today)}`}
      </Button>
    </>
  );
}
