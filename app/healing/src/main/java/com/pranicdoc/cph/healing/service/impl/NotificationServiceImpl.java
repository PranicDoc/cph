package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.common.enums.LinkStatus;
import com.pranicdoc.cph.common.util.PhoneNumberFormatter;
import com.pranicdoc.cph.healing.dto.FeedbackLinkResponse;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.service.NotificationService;
import com.pranicdoc.cph.notification.entity.FeedbackLink;
import com.pranicdoc.cph.notification.entity.NotificationOutbox;
import com.pranicdoc.cph.notification.event.OutboxCreatedEvent;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.notification.repository.OutboxRepository;
import com.pranicdoc.cph.patient.service.PatientService;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class NotificationServiceImpl implements NotificationService {
    private final OutboxRepository outboxRepository;
    private final FeedbackLinkRepository feedbackLinkRepository;
    private final PhoneNumberFormatter phoneNumberFormatter;
    private final PatientService patientService;
    private final ApplicationEventPublisher eventPublisher;

    @Value("${app.feedback.url}")
    private String feedbackUrl;

    @Value("${app.feedback.token-expiry-hours:48}")
    private int feedbackLinkExpiryHours;


    @Override
    public void sendFinalFeedbackNotification(HealingSession healingSession) {
        sendFeedbackNotification(healingSession, true);
    }

    @Override
    public void sendFeedbackNotification(HealingSession session, boolean isFinal) {
        HealingCase healingCase = session.getHealingCase();
        String patientNumber = patientService.getById(healingCase.getPatientId()).contact();
        try {
            patientNumber = phoneNumberFormatter.formatToE164(patientNumber);
        } catch (IllegalArgumentException e) {
            log.warn("Feedback notification skipped: the patient's number is invalid caseId={} isFinal={}",
                    healingCase.getId(), isFinal);
            return;
        }
        NotificationOutbox outbox = getNotificationOutbox(session, patientNumber, isFinal);
        NotificationOutbox saved = outboxRepository.save(outbox);
        publishSendNow(saved.getId());
    }

    /**
     * Hands out the link the patient may already have, given its full lifetime again, so an earlier
     * message keeps working; makes a new one only when none is usable.
     */
    @Override
    public FeedbackLinkResponse shareableFeedbackLink(HealingSession session, boolean isFinal) {
        HealingCase healingCase = session.getHealingCase();
        Instant now = Instant.now();
        FeedbackLink link = feedbackLinkRepository
                .findUsable(healingCase.getId(), isFinal, LinkStatus.ACTIVE, now).stream()
                .findFirst()
                .orElse(null);
        if (link == null) {
            feedbackLinkRepository.closeExpired(healingCase.getId(), isFinal, LinkStatus.USED, LinkStatus.ACTIVE, now);
            link = createFeedbackLink(healingCase, isFinal);
        } else {
            link.setExpiresAt(now.plus(feedbackLinkExpiryHours, ChronoUnit.HOURS));
            link = feedbackLinkRepository.save(link);
        }
        return new FeedbackLinkResponse(link.buildUrl(feedbackUrl), feedbackMessage(session, link),
                whatsappNumber(healingCase), link.getExpiresAt());
    }

    /** Null when the stored contact is not a phone number; the healer then picks the chat themselves. */
    private String whatsappNumber(HealingCase healingCase) {
        try {
            return phoneNumberFormatter.formatToE164(patientService.getById(healingCase.getPatientId()).contact());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /**
     * Asks for the row to be sent right after this transaction commits (OutboxDispatchListener).
     * Best-effort: a publish failure must not roll back the caller's transaction and lose the row —
     * it stays PENDING and OutboxSweeper sends it within 30 min.
     */
    private void publishSendNow(UUID outboxId) {
        try {
            eventPublisher.publishEvent(new OutboxCreatedEvent(outboxId));
        } catch (RuntimeException e) {
            log.warn("Could not schedule immediate send for outbox {}; sweeper will send it: {}", outboxId, e.toString());
        }
    }

    private NotificationOutbox getNotificationOutbox(HealingSession session, String patientNumber, boolean isFinal) {
        FeedbackLink feedbackLink = createFeedbackLink(session.getHealingCase(), isFinal);
        return new NotificationOutbox(patientNumber, feedbackMessage(session, feedbackLink));
    }

    private FeedbackLink createFeedbackLink(HealingCase healingCase, boolean isFinal) {
        return feedbackLinkRepository.save(
                FeedbackLink.builder()
                        .token(UUID.randomUUID().toString())
                        .caseId(healingCase.getId())
                        // 26-11: FeedbackLink now has a real healerId field (V20) — this is the
                        // CROSS-PLAN NOTE line flipped here, per 26-11's own plan text. Value was
                        // already correct since 26-09 (healingCase.getHealerId() directly); only the
                        // builder's target field name changes.
                        .healerId(healingCase.getHealerId())
                        .status(LinkStatus.ACTIVE)
                        .isFinal(isFinal)
                        .expiresAt(Instant.now().plus(feedbackLinkExpiryHours, ChronoUnit.HOURS))
                        .build()
        );
    }

    private String feedbackMessage(HealingSession session, FeedbackLink feedbackLink) {
        String dateStr = session.getSessionDate() != null ? session.getSessionDate().toString() : "recently";
        return String.format(
                "Hello, your healing session (Session #%d) on %s is marked as complete. " +
                        "Please take a moment to log your feedback. " +
                        "%s", session.getSessionNumber(), dateStr, feedbackLink.buildUrl(feedbackUrl)
        );
    }
}
