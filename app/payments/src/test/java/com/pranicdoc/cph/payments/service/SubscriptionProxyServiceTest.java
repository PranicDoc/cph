package com.pranicdoc.cph.payments.service;

import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.consent.model.Consent;
import com.pranicdoc.cph.consent.model.PolicyVersion;
import com.pranicdoc.cph.consent.repository.ConsentRepository;
import com.pranicdoc.cph.consent.repository.PolicyVersionRepository;
import com.pranicdoc.cph.payments.CreditServiceClient;
import com.pranicdoc.cph.payments.dto.CouponQuoteCommand;
import com.pranicdoc.cph.payments.dto.SubscribeCommand;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpMethod;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SubscriptionProxyServiceTest {

    private final UUID healerId = UUID.randomUUID();
    private final CreditServiceClient client = mock(CreditServiceClient.class);
    private final CreditService creditService = mock(CreditService.class);
    private final SecurityContextUtil security = mock(SecurityContextUtil.class);
    private final FeatureFlags flags = mock(FeatureFlags.class);
    private final ConsentRepository consents = mock(ConsentRepository.class);
    private final PolicyVersionRepository policies = mock(PolicyVersionRepository.class);
    private final SubscriptionProxyService service =
            new SubscriptionProxyService(client, creditService, security, flags, consents, policies);
    private final SubscribeCommand command = new SubscribeCommand(UUID.randomUUID(), "YEARLY", null);

    @BeforeEach
    void signedInWithAutoRenew() {
        when(security.getCurrentHealerId()).thenReturn(healerId);
        when(flags.autoRenewEnabled()).thenReturn(true);
        when(flags.razorpayCheckoutEnabled()).thenReturn(true);
        when(flags.monthlyOfferRecurring()).thenReturn(true);
    }

    private void published(int version) {
        PolicyVersion policy = PolicyVersion.builder().consentType("AUTO_RENEWAL_TERMS").policyVersion(version).build();
        when(policies.findTopByConsentTypeOrderByPolicyVersionDesc("AUTO_RENEWAL_TERMS"))
                .thenReturn(Optional.of(policy));
    }

    private void accepted(int version) {
        Consent consent = Consent.builder().policyVersion(version).acceptedAt(Instant.parse("2026-11-30T10:00:00Z")).build();
        when(consents.findTopBySubjectIdAndConsentTypeAndWithdrawnAtIsNullOrderByPolicyVersionDescAcceptedAtDesc(
                healerId, "AUTO_RENEWAL_TERMS")).thenReturn(Optional.of(consent));
    }

    @Test
    void couponQuoteIsRefusedWhileCheckoutIsOff() {
        when(flags.razorpayCheckoutEnabled()).thenReturn(false);

        assertThatThrownBy(() -> service.quoteCoupon(new CouponQuoteCommand("SAVE10", UUID.randomUUID(), "YEARLY")))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("403");
        verify(client, never()).exchange(any(), anyString(), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void subscribeFillsInTheBuyerOfferRulesAndStoredConsent() {
        published(2);
        accepted(2);

        service.subscribe(command, "k1");

        ArgumentCaptor<Object> body = ArgumentCaptor.forClass(Object.class);
        verify(client).exchange(eq(HttpMethod.POST), eq("/credits/subscriptions"), body.capture(), eq("k1"));
        assertThat((Map<String, Object>) body.getValue())
                .containsEntry("ownerId", healerId).containsEntry("ownerType", "HEALER")
                .containsEntry("monthlyOfferRecurring", true).containsEntry("yearlyOfferRecurring", false)
                .containsEntry("consentVersion", 2).containsEntry("consentedAt", "2026-11-30T10:00:00Z");
    }

    @Test
    void noSubscriptionWithoutTheFlagPublishedTermsOrCurrentConsent() {
        assertThatThrownBy(() -> service.subscribe(command, "k1")).isInstanceOf(ResponseStatusException.class);
        published(2);
        assertThatThrownBy(() -> service.subscribe(command, "k1")).isInstanceOf(ResponseStatusException.class);
        accepted(1);
        assertThatThrownBy(() -> service.subscribe(command, "k1")).isInstanceOf(ResponseStatusException.class);
        accepted(2);
        when(flags.autoRenewEnabled()).thenReturn(false);
        assertThatThrownBy(() -> service.subscribe(command, "k1")).isInstanceOf(ResponseStatusException.class);

        verify(client, never()).exchange(any(), anyString(), any(), any());
    }

    @Test
    void couponGuessingIsSlowedDown() {
        CouponQuoteCommand quote = new CouponQuoteCommand("X", UUID.randomUUID(), "YEARLY");
        int allowed = 0;
        try {
            for (int i = 0; i < 100; i++) {
                service.quoteCoupon(quote);
                allowed++;
            }
        } catch (ResponseStatusException e) {
            assertThat(e.getStatusCode().value()).isEqualTo(429);
        }
        assertThat(allowed).isBetween(20, 40); // 40 only if the minute rolls over mid-loop
    }
}
