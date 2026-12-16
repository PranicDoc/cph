package com.pranicdoc.cph.healing.service;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingDetails;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox.SyncStatus;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.ProtocolSyncOutboxRepository;
import com.pranicdoc.cph.healing.service.impl.CaseService;
import com.pranicdoc.cph.healing.service.impl.ProtocolSelectionResolver;
import com.pranicdoc.cph.healing.service.impl.ProtocolSyncService;
import com.pranicdoc.cph.healing.service.impl.ProtocolSyncSweeper;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.notification.channel.NotificationMessage;
import com.pranicdoc.cph.notification.service.NotificationSender;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.review.model.ReviewStage;
import com.pranicdoc.cph.review.model.ReviewStatus;
import com.pranicdoc.cph.review.model.ReviewSubmission;
import com.pranicdoc.cph.review.model.SubmittedVia;
import com.pranicdoc.cph.review.repository.ReviewSubmissionRepository;
import com.pranicdoc.cph.support.TestRedisConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** The background update of open cases after a catalog edit, with real transactions and row locks on H2. */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
// Case review on, so a sync that touched a review would show it.
@TestPropertySource(properties = "features.case-review.default=true")
class ProtocolSyncIntegrationTest {

    private static final String BOOK = "Advanced Pranic Healing";

    @MockitoBean private SecurityContextUtil security;
    @MockitoBean private HealerCacheService healerCacheService;
    @MockitoBean private NotificationSender notifications;
    @MockitoSpyBean private ProtocolSelectionResolver resolver;

    @Autowired private ProtocolSyncService sync;
    @Autowired private CaseService caseService;
    @Autowired private ProtocolSyncSweeper sweeper;
    @Autowired private ProtocolSyncOutboxRepository outbox;
    @Autowired private ProtocolCatalogRepository catalog;
    @Autowired private CaseRepository cases;
    @Autowired private PatientRepository patients;
    @Autowired private HealerRepository healers;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ReviewSubmissionRepository submissions;

    private UUID healer;
    private ProtocolCatalog protocol;

    @BeforeEach
    void seed() {
        outbox.deleteAll();
        healer = healers.saveAndFlush(Healer.builder().fullName("H").email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
        TenantContext.set(healer);
        protocol = catalog.saveAndFlush(ProtocolCatalog.builder().name("Migraine-" + UUID.randomUUID())
                .sourceBook(BOOK).pageNumber(95)
                .protocolType(com.pranicdoc.cph.common.enums.ProtocolType.PROTOCOL).build());
    }

    @AfterEach
    void clear() {
        reset(resolver);
        TenantContext.clear();
    }

    private UUID caseUsingTheProtocol(CaseStatus status) {
        return tx.execute(t -> {
            Patient patient = patients.save(Patient.create(new PatientCreateRequest("Asha", "Rao", null, null, null,
                    null, "9876543210", null, null, null, null, null, null, null), healer));
            HealingCase healingCase = HealingCase.create(patient.getId(), healer,
                    Declaration.builder().patientConsent(true).healerDeclaration(true)
                            .patientSignature("Asha Rao").healerSignature("H").signedAt(Instant.now()).build());
            healingCase.setStatus(status);
            var details = new HealingDetails();
            details.setHealingCase(healingCase);
            details.setProtocolName("Headache");
            details.setProtocols(new ArrayList<>(List.of(
                    new SelectedProtocol(protocol.getId(), "Headache", BOOK, 90))));
            healingCase.setHealingDetails(details);
            return cases.save(healingCase).getId();
        });
    }

    private String savedName(UUID caseId) {
        return tx.execute(t -> cases.findById(caseId).orElseThrow().getHealingDetails().getProtocolName());
    }

    /** A job row that no after-commit listener has started. */
    private UUID job() {
        return outbox.saveAndFlush(ProtocolSyncOutbox.job(protocol.getId())).getId();
    }

    private ProtocolSyncOutbox row(UUID id) {
        return outbox.findById(id).orElseThrow();
    }

    private void makeDue(UUID rowId) {
        jdbc.update("UPDATE protocol_sync_outbox SET updated_at = ? WHERE id = ?",
                java.sql.Timestamp.from(Instant.now().minus(Duration.ofHours(2))), rowId);
    }

    @Test
    void openCasesAreUpdatedAndClosedOnesAreNot() {
        UUID active = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID continued = caseUsingTheProtocol(CaseStatus.CONTINUED);
        UUID closed = caseUsingTheProtocol(CaseStatus.CLOSED);
        UUID jobId = job();

        sync.dispatch(jobId);

        assertThat(savedName(active)).isEqualTo(protocol.getName());
        assertThat(savedName(continued)).isEqualTo(protocol.getName());
        assertThat(savedName(closed)).isEqualTo("Headache");
        assertThat(jdbc.queryForObject("SELECT updated_by FROM healing_case WHERE id = ?", String.class, active))
                .isEqualTo("system:protocol-sync");
        assertThat(row(jobId).getStatus()).isEqualTo(SyncStatus.PROCESSED);
    }

    @Test
    void queuingStartsTheUpdateAfterTheCatalogEditCommits() {
        UUID active = caseUsingTheProtocol(CaseStatus.ACTIVE);

        tx.executeWithoutResult(t -> sync.enqueue(protocol.getId()));

        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(savedName(active)).isEqualTo(protocol.getName()));
    }

    @Test
    void aCaseAUserIsSavingIsSkippedWithoutWaitingAndPickedUpLater() throws Exception {
        UUID busy = caseUsingTheProtocol(CaseStatus.ACTIVE);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        Thread user = new Thread(() -> tx.executeWithoutResult(t -> {
            cases.lockRow(busy);
            locked.countDown();
            try {
                release.await(20, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }));
        user.start();
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
        UUID jobId = job();

        sync.dispatch(jobId);

        assertThat(savedName(busy)).isEqualTo("Headache");
        ProtocolSyncOutbox waiting = outbox.findAll().stream().filter(r -> busy.equals(r.getCaseId())).findFirst().orElseThrow();
        assertThat(waiting.getStatus()).isEqualTo(SyncStatus.PENDING);
        release.countDown();
        user.join();

        makeDue(waiting.getId());
        sweeper.sweep();

        assertThat(savedName(busy)).isEqualTo(protocol.getName());
        assertThat(row(waiting.getId()).getStatus()).isEqualTo(SyncStatus.PROCESSED);
        assertThat(row(waiting.getId()).getRetryCount()).isZero();
    }

    @Test
    void oneFailingCaseDoesNotStopTheOthersAndGoesToDlqAfterThreeRetriesWithOneAlert() {
        UUID broken = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID fine = caseUsingTheProtocol(CaseStatus.ACTIVE);
        healers.saveAndFlush(Healer.builder().fullName("Root").email(UUID.randomUUID() + "@root.com")
                .role(Role.SUPADM).build());
        doThrow(new IllegalStateException("boom")).when(resolver)
                .refresh(argThat(c -> c != null && broken.equals(c.getId())));
        UUID jobId = job();

        sync.dispatch(jobId);

        assertThat(savedName(fine)).isEqualTo(protocol.getName());
        assertThat(row(jobId).getStatus()).isEqualTo(SyncStatus.PROCESSED);
        UUID failed = outbox.findAll().stream().filter(r -> broken.equals(r.getCaseId())).findFirst().orElseThrow().getId();
        assertThat(row(failed).getStatus()).isEqualTo(SyncStatus.FAILED);

        for (int retry = 1; retry <= 3; retry++) {
            assertThat(row(failed).getStatus()).isEqualTo(SyncStatus.FAILED);
            sweeper.sweep();
        }

        assertThat(row(failed).getStatus()).isEqualTo(SyncStatus.DLQ);
        assertThat(row(failed).getRetryCount()).isEqualTo(3);
        sweeper.sweep();
        ArgumentCaptor<NotificationMessage> alert = ArgumentCaptor.forClass(NotificationMessage.class);
        verify(notifications, org.mockito.Mockito.atLeastOnce()).sendNow(alert.capture());
        assertThat(alert.getAllValues()).allSatisfy(message -> assertThat(message.body())
                .contains(protocol.getName()).doesNotContain("Asha"));
        assertThat(alert.getAllValues()).extracting(NotificationMessage::recipient).doesNotHaveDuplicates();
    }

    @Test
    void anInterruptedJobResumesAfterTheLastFinishedCase() {
        UUID first = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID second = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID jobId = job();
        tx.executeWithoutResult(t -> {
            ProtocolSyncOutbox interrupted = row(jobId);
            interrupted.setStatus(SyncStatus.PROCESSING);
            interrupted.setLastCaseId(first);
        });
        makeDue(jobId);

        sweeper.sweep();

        assertThat(savedName(first)).isEqualTo("Headache");
        assertThat(savedName(second)).isEqualTo(protocol.getName());
        assertThat(row(jobId).getStatus()).isEqualTo(SyncStatus.PROCESSED);
    }

    @Test
    void aPdfAskedForOnAClosedCaseRefreshesWhatIsSavedWithIt() {
        UUID closed = caseUsingTheProtocol(CaseStatus.CLOSED);
        org.mockito.Mockito.when(security.getCurrentRole()).thenReturn("HEALER");
        org.mockito.Mockito.when(security.getCurrentHealerId()).thenReturn(healer);

        caseService.buildAndEnqueuePdfJob(closed);

        assertThat(savedName(closed)).isEqualTo(protocol.getName());
        assertThat(tx.<String>execute(t -> cases.findById(closed).orElseThrow().getAdvancedBookPg())).isEqualTo("95");
    }

    private UUID submission(UUID caseId, ReviewStatus status) {
        return submissions.saveAndFlush(ReviewSubmission.builder().caseId(caseId).healerId(healer)
                .reviewerId(UUID.randomUUID()).stage(ReviewStage.REVIEWER).status(status)
                .submittedVia(SubmittedVia.MANUAL).build()).getId();
    }

    /** Owner decision: a catalog protocol update leaves every case review as it was. */
    @Test
    void aCatalogUpdateLeavesTheCaseReviewAlone() {
        org.mockito.Mockito.when(security.getCurrentHealerIdOrNull()).thenReturn(healer);
        org.mockito.Mockito.when(security.getCurrentHealerId()).thenReturn(healer);
        UUID approvedCase = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID pendingCase = caseUsingTheProtocol(CaseStatus.ACTIVE);
        UUID approved = submission(approvedCase, ReviewStatus.APPROVED);
        UUID pending = submission(pendingCase, ReviewStatus.PENDING_REVIEW);

        sync.dispatch(job());

        assertThat(savedName(approvedCase)).isEqualTo(protocol.getName());
        assertThat(savedName(pendingCase)).isEqualTo(protocol.getName());
        ReviewSubmission stillApproved = submissions.findById(approved).orElseThrow();
        assertThat(stillApproved.getStatus()).isEqualTo(ReviewStatus.APPROVED);
        assertThat(stillApproved.isDismissedFromApproved()).isFalse();
        assertThat(stillApproved.getDismissReason()).isNull();
        assertThat(submissions.findById(pending).orElseThrow().getStatus()).isEqualTo(ReviewStatus.PENDING_REVIEW);
        assertThat(submissions.findAll()).filteredOn(s -> approvedCase.equals(s.getCaseId())
                || pendingCase.equals(s.getCaseId())).hasSize(2);
    }
}
