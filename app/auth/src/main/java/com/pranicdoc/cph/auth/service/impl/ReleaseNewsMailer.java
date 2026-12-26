package com.pranicdoc.cph.auth.service.impl;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.notification.service.NotificationSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;

/** Emails a release's news to every active healer who has not turned these emails off. */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReleaseNewsMailer {

    private final HealerRepository healers;
    private final AccountEmails emails;
    private final NotificationSender sender;

    @Value("${app.invite.url}")
    private String inviteUrl;

    public List<Healer> recipients() {
        return healers.findByRoleAndActiveTrue(Role.HEALER).stream().filter(Healer::isReleaseEmails).toList();
    }

    /** One after the other on a thread of its own, so the caller isn't kept waiting for the mail server. */
    @Async("releaseNewsExecutor")
    public void send(List<Healer> recipients, List<String> notes) {
        long sent = recipients.stream()
                .filter(h -> sender.sendNow(emails.releaseNews(h.getEmail(), h.getFullName(), notes, inviteUrl)))
                .count();
        log.info("Release news emailed to {} of {} healers", sent, recipients.size());
    }
}
