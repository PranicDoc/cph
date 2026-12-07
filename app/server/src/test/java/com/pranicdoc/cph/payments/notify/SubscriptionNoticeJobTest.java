package com.pranicdoc.cph.payments.notify;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.notification.channel.NotificationMessage;
import com.pranicdoc.cph.notification.email.EmailTemplates;
import com.pranicdoc.cph.notification.service.NotificationSender;
import com.pranicdoc.cph.payments.CreditServiceClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpMethod;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SubscriptionNoticeJobTest {

    private final UUID noticeId = UUID.randomUUID();
    private final UUID healerId = UUID.randomUUID();
    private final CreditServiceClient client = mock(CreditServiceClient.class);
    private final HealerRepository healers = mock(HealerRepository.class);
    private final NotificationSender sender = mock(NotificationSender.class);
    private final SubscriptionNoticeJob job = new SubscriptionNoticeJob(client, healers, sender, new EmailTemplates(),
            new ObjectMapper().registerModule(new JavaTimeModule()), "https://app.example.test/accept-invite");

    @BeforeEach
    void onePriceChangeNotice() {
        String json = """
                [{"id":"%s","type":"PRICE_CHANGED","owner_type":"HEALER","owner_id":"%s","package_name":"PRO",
                  "billing_cycle":"MONTHLY","old_amount_paise":50000,"new_amount_paise":60050,
                  "access_until":"2026-12-31T10:00:00Z"}]""".formatted(noticeId, healerId);
        when(client.exchange(HttpMethod.GET, "/credits/admin/subscription-notices", null, null)).thenReturn(json);
        Healer healer = new Healer();
        healer.setEmail("someone@example.test");
        healer.setFullName("Asha");
        when(healers.findById(healerId)).thenReturn(Optional.of(healer));
    }

    private void verifyAcknowledged() {
        verify(client).exchange(eq(HttpMethod.POST), eq("/credits/admin/subscription-notices/{id}/ack"),
                isNull(), isNull(), eq(noticeId));
    }

    @Test
    void emailsTheNewPriceWithALinkToTheAppAndThenAcknowledges() {
        when(sender.sendNow(any())).thenReturn(true);

        job.run();

        ArgumentCaptor<NotificationMessage> mail = ArgumentCaptor.forClass(NotificationMessage.class);
        verify(sender).sendNow(mail.capture());
        assertThat(mail.getValue().toString())
                .contains("Rs 500 per month").contains("Rs 600.50").contains("31 Dec 2026")
                .contains("View plans: https://app.example.test\n").doesNotContain("accept-invite");
        verifyAcknowledged();
    }

    @Test
    void aFailedEmailIsNotAcknowledgedSoItIsRetried() {
        when(sender.sendNow(any())).thenReturn(false);

        job.run();

        verify(client, never()).exchange(eq(HttpMethod.POST), any(), any(), any(), any());
    }
}
