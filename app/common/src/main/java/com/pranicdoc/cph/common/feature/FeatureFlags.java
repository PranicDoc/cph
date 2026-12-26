package com.pranicdoc.cph.common.feature;

import com.pranicdoc.cph.common.security.SecurityContextUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Feature flags, evaluated per healer through Harness FME. The traffic key is the healer's UUID, never an
 * email or any other personal data, so the enabled users can be managed in the Harness console.
 * Safe default is off: a flag is on only when the treatment is exactly {@code on}; {@code off},
 * {@code control}, anything else, a missing healer, or any failure means off.
 * Without an SDK key no source exists and the configured default applies to everyone instead.
 */
@Slf4j
@Component
public class FeatureFlags {

    public static final String CASE_REVIEW_FLAG = "case_review_enabled";

    /** Online (Razorpay) payment for paid packages. */
    public static final String RAZORPAY_CHECKOUT_FLAG = "razorpay_checkout_enabled";

    /** On: the monthly offer price is charged every month. Off: the first month only. */
    public static final String MONTHLY_OFFER_RECURRING_FLAG = "monthly_offer_recurring_enabled";
    /** On: the yearly offer price is charged every year. Off: the first year only. */
    public static final String YEARLY_OFFER_RECURRING_FLAG = "yearly_offer_recurring_enabled";

    /** Whether a healer may choose auto-renew. Off: monthly and yearly are bought again by hand. */
    public static final String AUTO_RENEW_FLAG = "subscription_autorenew_enabled";

    /** Importing old cases from a PDF of the healing sheet. */
    public static final String CASE_IMPORT_FLAG = "case_import_enabled";

    private static final String ON = "on";

    private final ObjectProvider<TreatmentSource> source;
    private final SecurityContextUtil securityContext;
    private final boolean caseReviewDefault;
    private final boolean razorpayCheckoutDefault;
    private final boolean monthlyOfferRecurringDefault;
    private final boolean yearlyOfferRecurringDefault;
    private final boolean autoRenewDefault;
    private final boolean caseImportDefault;

    // Hand-written: @Value constructor parameter.
    public FeatureFlags(ObjectProvider<TreatmentSource> source, SecurityContextUtil securityContext,
                        @Value("${features.case-review.default:false}") boolean caseReviewDefault,
                        @Value("${features.razorpay-checkout.default:false}") boolean razorpayCheckoutDefault,
                        @Value("${features.monthly-offer-recurring.default:false}") boolean monthlyOfferRecurringDefault,
                        @Value("${features.yearly-offer-recurring.default:false}") boolean yearlyOfferRecurringDefault,
                        @Value("${features.subscription-autorenew.default:false}") boolean autoRenewDefault,
                        @Value("${features.case-import.default:false}") boolean caseImportDefault) {
        this.source = source;
        this.securityContext = securityContext;
        this.caseReviewDefault = caseReviewDefault;
        this.razorpayCheckoutDefault = razorpayCheckoutDefault;
        this.monthlyOfferRecurringDefault = monthlyOfferRecurringDefault;
        this.yearlyOfferRecurringDefault = yearlyOfferRecurringDefault;
        this.autoRenewDefault = autoRenewDefault;
        this.caseImportDefault = caseImportDefault;
    }

    /** Case review for the signed-in healer; off when nobody is signed in. */
    public boolean caseReviewEnabled() {
        return caseReviewEnabledFor(securityContext.getCurrentHealerIdOrNull());
    }

    /** Case review for the given healer, for callers outside the healer's own request (events, webhooks). */
    public boolean caseReviewEnabledFor(UUID healerId) {
        return enabled(CASE_REVIEW_FLAG, healerId, caseReviewDefault);
    }

    /** Paying online for the signed-in healer; off when nobody is signed in. */
    public boolean razorpayCheckoutEnabled() {
        return enabled(RAZORPAY_CHECKOUT_FLAG, securityContext.getCurrentHealerIdOrNull(), razorpayCheckoutDefault);
    }

    public boolean monthlyOfferRecurring() {
        return enabled(MONTHLY_OFFER_RECURRING_FLAG, securityContext.getCurrentHealerIdOrNull(),
                monthlyOfferRecurringDefault);
    }

    public boolean yearlyOfferRecurring() {
        return enabled(YEARLY_OFFER_RECURRING_FLAG, securityContext.getCurrentHealerIdOrNull(),
                yearlyOfferRecurringDefault);
    }

    /** Auto-renew needs online payment too. */
    public boolean autoRenewEnabled() {
        return razorpayCheckoutEnabled()
                && enabled(AUTO_RENEW_FLAG, securityContext.getCurrentHealerIdOrNull(), autoRenewDefault);
    }

    /** Importing old cases for the signed-in healer; off when nobody is signed in. */
    public boolean caseImportEnabled() {
        return enabled(CASE_IMPORT_FLAG, securityContext.getCurrentHealerIdOrNull(), caseImportDefault);
    }

    private boolean enabled(String flag, UUID healerId, boolean dflt) {
        TreatmentSource treatments = source.getIfAvailable();
        if (treatments == null) {
            return dflt;
        }
        if (healerId == null) {
            return false;
        }
        try {
            return ON.equals(treatments.treatment(healerId.toString(), flag));
        } catch (RuntimeException e) {
            log.warn("Flag {} evaluation failed, treating as off: {}", flag, e.toString());
            return false;
        }
    }
}
