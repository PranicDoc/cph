package com.pranicdoc.cph.auth.service;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.impl.AccountEmails;
import com.pranicdoc.cph.auth.service.impl.ReleaseNewsMailer;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.notification.channel.NotificationMessage;
import com.pranicdoc.cph.notification.service.NotificationSender;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ReleaseNewsMailerTest {

    private final HealerRepository healers = mock(HealerRepository.class);
    private final AccountEmails emails = mock(AccountEmails.class);
    private final NotificationSender sender = mock(NotificationSender.class);
    private final ReleaseNewsMailer mailer = new ReleaseNewsMailer(healers, emails, sender);

    @Test
    void leavesOutHealersWhoTurnedTheEmailsOff() {
        Healer on = healer("asha@example.com", true);
        when(healers.findByRoleAndActiveTrue(Role.HEALER)).thenReturn(List.of(on, healer("ravi@example.com", false)));

        assertThat(mailer.recipients()).containsExactly(on);
    }

    @Test
    void oneFailedEmailDoesNotStopTheRest() {
        NotificationMessage first = NotificationMessage.email("asha@example.com", "s", "b");
        NotificationMessage second = NotificationMessage.email("ravi@example.com", "s", "b");
        when(emails.releaseNews(eq("asha@example.com"), any(), any(), any())).thenReturn(first);
        when(emails.releaseNews(eq("ravi@example.com"), any(), any(), any())).thenReturn(second);
        when(sender.sendNow(first)).thenReturn(false);

        mailer.send(List.of(healer("asha@example.com", true), healer("ravi@example.com", true)), List.of("A change"));

        verify(sender).sendNow(first);
        verify(sender).sendNow(second);
    }

    private static Healer healer(String email, boolean releaseEmails) {
        return Healer.builder().fullName("H").email(email).role(Role.HEALER).releaseEmails(releaseEmails).build();
    }
}
