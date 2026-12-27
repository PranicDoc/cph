# Flow: Credits and payments

## Trigger

- A case is unlocked, an imported case gets its first new session, or a PDF is generated for a case never charged
  (one credit each, see
  `docs/flows/healing-case.md` and `docs/flows/pdf-generation.md`).
- A healer views packages, top-up packs, balance and transactions, buys a plan or top-up, subscribes, quotes a coupon
  or cancels a subscription (`/api/credits/...`).
- Razorpay posts a payment event (`POST /api/webhooks/razorpay`, public, signed).
- An admin manages credit packages, top-up packs, adjustments and coupons (`/api/admin/credit/...`).
- With `subscription.notices.enabled=true`, a scheduled job emails subscribers about stopped or failed renewals.

All balances, packages, orders and subscriptions live in creditService; cph holds no credit data. Every call goes
through `CreditServiceClient` with a server-side `X-Api-Key`
(`app/payments/src/main/java/com/pranicdoc/cph/payments/config/CreditProxyConfig.java#creditServiceRestClient`).

## Steps

Charging a credit:

1. The caller first asks `CreditGateService.isExhausted` (Redis flag `credits:exhausted:<healerId>`) for the unlock
   path; a set flag refuses at once without calling creditService
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/service/impl/CreditGateServiceImpl.java#isExhausted`).
2. `checkAndDeduct` sends `POST /credits/deduct` with idempotency key `<caseHealerId>-<caseId>`, so one case is
   never charged twice. `INSUFFICIENT` sets the exhausted flag (24 h) and throws `InsufficientCreditsException`
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/service/impl/CreditGateServiceImpl.java#checkAndDeduct`).
3. The call runs under the `creditService` circuit breaker. Any failure other than insufficient credits falls back
   to `checkAndDeductFallback`, which logs `CREDIT_GATE_FAIL_OPEN ... needsReconciliation=true` and lets the
   caller continue (fail open).

Buying:

4. `CreditProxyController` and `SubscriptionProxyController` forward requests to creditService and return its JSON
   and status unchanged; orders and subscriptions require `X-Idempotency-Key`
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/CreditProxyController.java#createOrder`).
5. `CreditServiceImpl` decides what may be bought: with `razorpay_checkout_enabled` off only free packages can be
   ordered; with it on the legacy direct purchase takes only free packages. Unknown package or period counts as
   paid. A purchase or confirm clears the exhausted flag and evicts the healer's cached dashboard summary and
   credit usage
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/service/impl/CreditServiceImpl.java#purchase`).
6. Razorpay webhook: `RazorpayWebhookProxyController.razorpay` requires the `X-Razorpay-Signature` header and a
   configured secret, reads at most 256 KB, verifies the HMAC, forwards the raw body to creditService and, when the
   payment settled for a healer, clears that healer's exhausted flag
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/RazorpayWebhookProxyController.java#razorpay`).

Admin and notices:

7. `AdminCreditController` and `AdminCouponController` proxy package, top-up, adjustment and coupon management,
   gated by `PACKAGES:*` and credit-account permissions
   (`app/admin/src/main/java/com/pranicdoc/cph/admin/AdminCouponController.java`).
8. `SubscriptionNoticeJob.run` reads pending notices from creditService, emails the healer, and acknowledges a notice
   only after its email went out
   (`app/payments/src/main/java/com/pranicdoc/cph/payments/notify/SubscriptionNoticeJob.java#run`).

## Components

- payments: `CreditGateService(Impl)`, `CreditService(Impl)`, `CreditServiceClient`, `CreditProxyController`,
  `SubscriptionProxyController`, `SubscriptionProxyService`, `RazorpayWebhookProxyController`,
  `RazorpayWebhookVerifier`, `SubscriptionNoticeJob`, `CreditProxyConfig`.
- admin: `AdminCreditController`, `AdminCouponController`, `UpstreamErrors`.
- healing: `CaseService.unlock`, `CaseService.postMessageToGeneratePdf` (callers of the gate).
- auth: `InviteService.acceptInvite` (creates the credit account).
- common: `FeatureFlags` (`razorpay_checkout_enabled`, offer-recurring and auto-renew flags).
- External: creditService, Razorpay, Redis.
- ui: `ui/src/pages/admin/PackagesPage.tsx`, `ui/src/pages/admin/CouponsPage.tsx`,
  `ui/src/pages/admin/AccountsPage.tsx`, `ui/src/lib/razorpay.ts`.

## Data

- No cph tables. Redis key `credits:exhausted:<healerId>` (24 h TTL). Cache entries `dashboard.summary` and
  `dashboard.credit-usage` are evicted on purchase.
- creditService owns accounts, transactions, packages, orders, subscriptions, coupons.

## Failure paths

- No credits: 402 (`InsufficientCreditsException`), no case unlocked or job created.
- creditService down or slow: deductions fail open (logged for reconciliation); the circuit opens after 50 % failures
  in 10 calls for 30 s. Proxy screens get the upstream or connection error.
- Redis down: the exhausted check returns false and every charge goes to creditService.
- Paid package while checkout is off: 403 "Online payment is not available for your account yet".
- Webhook without signature: 400; secret unset: 503 (Razorpay redelivers later); body over 256 KB: 413; bad
  signature: 400.

## Diagram

```mermaid
sequenceDiagram
    participant Caller as CaseService
    participant Gate as CreditGateService
    participant Redis as Redis
    participant Credit as creditService
    participant RZP as Razorpay
    participant Hook as RazorpayWebhookProxyController
    Caller->>Gate: isExhausted(healer)
    Gate->>Redis: GET credits:exhausted:<id>
    Caller->>Gate: checkAndDeduct(healer, case)
    Gate->>Credit: POST /credits/deduct (idempotency key)
    alt INSUFFICIENT
        Gate->>Redis: SET flag 24 h
        Gate-->>Caller: 402
    else creditService down
        Gate-->>Caller: continue (fail open, logged)
    end
    RZP->>Hook: POST /api/webhooks/razorpay (signed)
    Hook->>Credit: forward raw body
    Hook->>Redis: clear flag for healer
```
