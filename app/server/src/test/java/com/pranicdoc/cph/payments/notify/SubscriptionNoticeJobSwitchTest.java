package com.pranicdoc.cph.payments.notify;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.notification.email.EmailTemplates;
import com.pranicdoc.cph.notification.service.NotificationSender;
import com.pranicdoc.cph.payments.CreditServiceClient;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** The notice job only exists when subscription.notices.enabled=true; by default it is off. */
class SubscriptionNoticeJobSwitchTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withPropertyValues("app.invite.url=https://app.example.com/invite")
            .withBean(CreditServiceClient.class, () -> mock(CreditServiceClient.class))
            .withBean(HealerRepository.class, () -> mock(HealerRepository.class))
            .withBean(NotificationSender.class, () -> mock(NotificationSender.class))
            .withBean(EmailTemplates.class, EmailTemplates::new)
            .withBean(ObjectMapper.class, ObjectMapper::new)
            .withUserConfiguration(SubscriptionNoticeJob.class);

    @Test
    void offByDefault() {
        runner.run(ctx -> assertThat(ctx).doesNotHaveBean(SubscriptionNoticeJob.class));
    }

    @Test
    void offWhenFalse() {
        runner.withPropertyValues("subscription.notices.enabled=false")
                .run(ctx -> assertThat(ctx).doesNotHaveBean(SubscriptionNoticeJob.class));
    }

    @Test
    void onWhenTrue() {
        runner.withPropertyValues("subscription.notices.enabled=true")
                .run(ctx -> assertThat(ctx).hasSingleBean(SubscriptionNoticeJob.class));
    }
}
