package com.pranicdoc.cph.healing.service;

import com.pranicdoc.cph.support.TestRedisConfig;
import com.pranicdoc.cph.common.enums.LinkStatus;
import com.pranicdoc.cph.healing.dto.FeedbackLinkResponse;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.notification.entity.FeedbackLink;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.notification.repository.OutboxRepository;
import com.pranicdoc.cph.patient.dto.PatientResponse;
import com.pranicdoc.cph.patient.service.PatientService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The link a healer sends by hand, against the real link queries. */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
@Transactional
class ShareableFeedbackLinkTest {

    @MockitoBean private PatientService patientService;
    @Autowired private NotificationService notificationService;
    @Autowired private FeedbackLinkRepository links;
    @Autowired private OutboxRepository outbox;
    @Autowired private EntityManager em;

    private final UUID caseId = UUID.randomUUID();
    private final PatientResponse patient = mock(PatientResponse.class);
    private HealingSession session;

    @BeforeEach
    void setUp() {
        HealingCase healingCase = mock(HealingCase.class);
        when(healingCase.getId()).thenReturn(caseId);
        when(healingCase.getHealerId()).thenReturn(UUID.randomUUID());
        session = HealingSession.builder().healingCase(healingCase).sessionNumber(2)
                .sessionDate(LocalDate.of(2026, 12, 24)).build();
        when(patient.contact()).thenReturn("9876543210");
        when(patientService.getById(any())).thenReturn(patient);
    }

    @Test
    void reusesTheLinkThePatientHas_andRenewsIt_andSendsNothing() {
        FeedbackLink existing = link(false, Instant.now().plus(1, ChronoUnit.HOURS));
        long queued = outbox.count();

        FeedbackLinkResponse shared = notificationService.shareableFeedbackLink(session, false);

        assertThat(shared.url()).contains("token=" + existing.getToken());
        assertThat(shared.message()).contains(shared.url());
        assertThat(shared.whatsappNumber()).isEqualTo("+919876543210");
        assertThat(shared.expiresAt()).isAfter(Instant.now().plus(24, ChronoUnit.HOURS));
        assertThat(outbox.count()).isEqualTo(queued);
    }

    @Test
    void replacesAnExpiredLink_andLeavesTheOtherKindAlone() {
        FeedbackLink expired = link(false, Instant.now().minus(1, ChronoUnit.HOURS));
        FeedbackLink finalLink = link(true, Instant.now().plus(1, ChronoUnit.HOURS));

        FeedbackLinkResponse shared = notificationService.shareableFeedbackLink(session, false);
        em.flush();
        em.clear();

        assertThat(shared.url()).doesNotContain(expired.getToken()).doesNotContain(finalLink.getToken());
        assertThat(links.findById(expired.getToken()).orElseThrow().getStatus()).isEqualTo(LinkStatus.USED);
        assertThat(links.findById(finalLink.getToken()).orElseThrow().getStatus()).isEqualTo(LinkStatus.ACTIVE);
    }

    @Test
    void aContactThatIsNotAPhoneNumber_stillGivesALink() {
        when(patient.contact()).thenReturn("not a number");

        FeedbackLinkResponse shared = notificationService.shareableFeedbackLink(session, true);

        assertThat(shared.whatsappNumber()).isNull();
        assertThat(shared.url()).contains("final=true");
    }

    private FeedbackLink link(boolean isFinal, Instant expiresAt) {
        FeedbackLink saved = links.saveAndFlush(FeedbackLink.builder().token(UUID.randomUUID().toString())
                .caseId(caseId).healerId(UUID.randomUUID()).isFinal(isFinal).expiresAt(expiresAt).build());
        em.clear();
        return saved;
    }
}
