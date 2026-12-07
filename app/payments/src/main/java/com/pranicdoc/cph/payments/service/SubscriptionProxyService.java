package com.pranicdoc.cph.payments.service;

import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.consent.model.Consent;
import com.pranicdoc.cph.consent.repository.ConsentRepository;
import com.pranicdoc.cph.consent.repository.PolicyVersionRepository;
import com.pranicdoc.cph.payments.CreditServiceClient;
import com.pranicdoc.cph.payments.dto.CouponQuoteCommand;
import com.pranicdoc.cph.payments.dto.SubscribeCommand;
import com.pranicdoc.cph.payments.dto.SubscriptionConfirmCommand;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Coupon previews and auto-renew for the signed-in healer. The buyer's identity, the offer flags and
 * the consent record come from cph; nothing of that kind is taken from the browser.
 */
@Service
@RequiredArgsConstructor
public class SubscriptionProxyService {

    public static final String CONSENT_TYPE = "AUTO_RENEWAL_TERMS";
    /** Slows down guessing coupon codes. Per instance, which is enough for that. */
    private static final int QUOTES_PER_MINUTE = 20;

    private final CreditServiceClient client;
    private final CreditService creditService;
    private final SecurityContextUtil securityContext;
    private final FeatureFlags featureFlags;
    private final ConsentRepository consents;
    private final PolicyVersionRepository policyVersions;
    private final Map<UUID, long[]> quoteWindows = new ConcurrentHashMap<>();

    public String quoteCoupon(CouponQuoteCommand command) {
        if (!featureFlags.razorpayCheckoutEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Coupons are not available for your account yet");
        }
        UUID healerId = securityContext.getCurrentHealerId();
        limitQuotes(healerId);
        Map<String, Object> body = forHealer(healerId);
        body.put("code", command.code());
        body.put("packageId", command.packageId());
        body.put("billingCycle", command.billingCycle());
        return client.exchange(HttpMethod.POST, "/credits/coupons/quote", body, null);
    }

    public String subscribe(SubscribeCommand command, String idempotencyKey) {
        if (!featureFlags.autoRenewEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Auto-renew is not available for your account yet");
        }
        UUID healerId = securityContext.getCurrentHealerId();
        Consent consent = currentConsent(healerId);
        Map<String, Object> body = forHealer(healerId);
        body.put("packageId", command.packageId());
        body.put("billingCycle", command.billingCycle());
        body.put("couponCode", command.couponCode());
        body.put("consentVersion", consent.getPolicyVersion());
        // The stored acceptance time, so a retry sends the identical request.
        body.put("consentedAt", consent.getAcceptedAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS).toString());
        return client.exchange(HttpMethod.POST, "/credits/subscriptions", body, idempotencyKey);
    }

    /** Not behind the flags: a payment already made must always be settled. */
    public String confirm(UUID subscriptionId, SubscriptionConfirmCommand command) {
        UUID healerId = securityContext.getCurrentHealerId();
        Map<String, Object> body = new HashMap<>();
        body.put("ownerType", "HEALER");
        body.put("ownerId", healerId);
        body.put("payment_id", command.paymentId());
        body.put("signature", command.signature());
        String result = client.exchange(HttpMethod.POST, "/credits/subscriptions/{id}/confirm", body, null,
                subscriptionId);
        creditService.refreshAfterPayment(healerId);
        return result;
    }

    /** The healer's subscription as JSON, or null. */
    public String current() {
        return client.exchange(HttpMethod.GET, "/credits/subscriptions/current?ownerType=HEALER&ownerId={id}",
                null, null, securityContext.getCurrentHealerId());
    }

    /** Always allowed, whatever the flags say. */
    public void cancel() {
        client.exchange(HttpMethod.POST, "/credits/subscriptions/cancel?ownerType=HEALER&ownerId={id}",
                null, null, securityContext.getCurrentHealerId());
    }

    private Map<String, Object> forHealer(UUID healerId) {
        Map<String, Object> body = new HashMap<>();
        body.put("ownerType", "HEALER");
        body.put("ownerId", healerId);
        body.put("monthlyOfferRecurring", featureFlags.monthlyOfferRecurring());
        body.put("yearlyOfferRecurring", featureFlags.yearlyOfferRecurring());
        return body;
    }

    /** The healer must have accepted the terms as currently published. */
    private Consent currentConsent(UUID healerId) {
        int published = policyVersions.findTopByConsentTypeOrderByPolicyVersionDesc(CONSENT_TYPE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                        "Auto-renewal terms have not been published yet"))
                .getPolicyVersion();
        return consents.findTopBySubjectIdAndConsentTypeAndWithdrawnAtIsNullOrderByPolicyVersionDescAcceptedAtDesc(
                        healerId, CONSENT_TYPE)
                .filter(accepted -> accepted.getPolicyVersion() >= published)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                        "Please accept the auto-renewal terms first"));
    }

    private void limitQuotes(UUID healerId) {
        long minute = Instant.now().getEpochSecond() / 60;
        long[] window = quoteWindows.compute(healerId, (id, w) ->
                w == null || w[0] != minute ? new long[] {minute, 1} : new long[] {minute, w[1] + 1});
        if (window[1] > QUOTES_PER_MINUTE) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many coupon checks. Try again in a minute.");
        }
    }
}
