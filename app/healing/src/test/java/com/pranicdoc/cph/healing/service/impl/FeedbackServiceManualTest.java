package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.FeedbackSource;
import com.pranicdoc.cph.common.enums.FeedbackType;
import com.pranicdoc.cph.common.exception.CaseLockedException;
import com.pranicdoc.cph.common.exception.FeedbackAlreadySubmittedException;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.validation.TextLimits;
import com.pranicdoc.cph.healing.dto.CaseFeedbackResponse;
import com.pranicdoc.cph.healing.dto.FeedbackLinkResponse;
import com.pranicdoc.cph.healing.dto.ManualFeedbackRequest;
import com.pranicdoc.cph.healing.dto.QualitativeFeedbackRequest;
import com.pranicdoc.cph.healing.dto.SymptomFeedbackRequest;
import com.pranicdoc.cph.healing.model.DeclarationDates;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.model.QualitativeFeedback;
import com.pranicdoc.cph.healing.model.SymptomFeedback;
import com.pranicdoc.cph.healing.repository.QualitativeFeedbackRepository;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.healing.repository.SymptomFeedbackRepository;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Unit coverage for the healer's manual feedback entry and the healing date / source that both
 * feedback paths now record.
 */
@ExtendWith(MockitoExtension.class)
class FeedbackServiceManualTest {

    @Mock private SymptomFeedbackRepository symptomFeedbackRepository;
    @Mock private com.pranicdoc.cph.healing.repository.CaseSymptomRepository caseSymptomRepository;
    @Mock private QualitativeFeedbackRepository qualitativeFeedbackRepository;
    @Mock private SessionService sessionService;
    @Mock private FeedbackLinkRepository feedbackLinkRepository;
    @Mock private CaseService caseService;
    @Mock private SessionRepository sessionRepository;
    @Mock private SecurityContextUtil securityContextUtil;

    // Stale-approval dismissal on every case write (case review); verified in DismissalWritePathsTest.
    @Mock
    private com.pranicdoc.cph.review.service.ReviewDismissalService reviewDismissalService;

    @Mock private com.pranicdoc.cph.healing.service.NotificationService notificationService;

    @InjectMocks private FeedbackService feedbackService;

    private final UUID caseId = UUID.randomUUID();
    private final UUID healerId = UUID.randomUUID();
    private final UUID symptomId = UUID.randomUUID();
    private final HealingSession first = session(1, LocalDate.of(2026, 10, 1));
    private final HealingSession second = session(2, LocalDate.of(2026, 10, 8));

    @BeforeEach
    void setUp() {
        HealingCase healingCase = HealingCase.builder().build();
        healingCase.setHealerId(healerId);
        lenient().when(caseService.findOrThrow(caseId)).thenReturn(healingCase);
        lenient().when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        lenient().when(sessionRepository.findByHealingCaseIdOrderBySessionNumberAsc(caseId))
                .thenReturn(List.of(first, second));
        // Every symptom these tests rate is one of the case's own.
        lenient().when(caseSymptomRepository.countByHealingCase_IdAndIdIn(org.mockito.ArgumentMatchers.eq(caseId), any()))
                .thenAnswer(call -> (long) ((java.util.Collection<?>) call.getArgument(1)).size());
    }

    @Test
    void shareLink_isForTheLatestSession() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);
        FeedbackLinkResponse link = new FeedbackLinkResponse("url", "message", null, java.time.Instant.now());
        when(notificationService.shareableFeedbackLink(second, false)).thenReturn(link);

        assertSame(link, feedbackService.shareLink(caseId, false));
    }

    @Test
    void shareLink_isRefused_whenItIsNotMyCase_orIsLocked_orTheFeedbackIsAlreadyIn() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);
        when(qualitativeFeedbackRepository.existsByHealingSessionIdAndFeedbackType(second.getId(), FeedbackType.INTERIM))
                .thenReturn(true);
        assertThrows(FeedbackAlreadySubmittedException.class, () -> feedbackService.shareLink(caseId, false));

        caseService.findOrThrow(caseId).setStatus(CaseStatus.LOCKED);
        assertThrows(CaseLockedException.class, () -> feedbackService.shareLink(caseId, false));

        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        assertThrows(AccessDeniedException.class, () -> feedbackService.shareLink(caseId, false));
        verifyNoInteractions(notificationService);
    }

    @Test
    void manualInterim_resavesARatingTheSessionAlreadyHas_evenWhenItsSymptomRowIsGone() {
        // Rated before case edits kept symptom ids: the stored rating points at a symptom row that no longer exists.
        UUID gone = UUID.randomUUID();
        SymptomFeedback stored = SymptomFeedback.builder().healingSession(first).caseSymptomId(gone)
                .rating(3).source(FeedbackSource.WHATSAPP).build();
        when(symptomFeedbackRepository.findByHealingSessionId(first.getId())).thenReturn(List.of(stored));
        lenient().when(caseSymptomRepository.countByHealingCase_IdAndIdIn(caseId, java.util.Set.of(gone)))
                .thenReturn(0L);

        feedbackService.saveManualFeedback(caseId, new ManualFeedbackRequest(FeedbackType.INTERIM, first.getId(),
                List.of(new SymptomFeedbackRequest(gone, 5, "")), "Calmer", null));

        assertSame(stored, savedSymptoms().get(0));
        assertEquals(5, stored.getRating());
    }

    @Test
    void aSymptomOfAnotherCase_isRejected_onBothPaths() {
        UUID foreign = UUID.randomUUID();
        when(caseSymptomRepository.countByHealingCase_IdAndIdIn(caseId, java.util.Set.of(foreign))).thenReturn(0L);
        List<SymptomFeedbackRequest> rating = List.of(new SymptomFeedbackRequest(foreign, 7, ""));

        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveSymptomFeedback(caseId, rating));
        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId,
                new ManualFeedbackRequest(FeedbackType.INTERIM, first.getId(), rating, "x", null)));
        verify(symptomFeedbackRepository, never()).saveAllAndFlush(anyList());
    }

    @Test
    void manualInterim_isSavedOnThePickedSession_datedWithIt_markedManual() {
        feedbackService.saveManualFeedback(caseId, interim(first, "Calmer"));

        SymptomFeedback symptom = savedSymptoms().get(0);
        assertSame(first, symptom.getHealingSession());
        assertEquals(LocalDate.of(2026, 10, 1), symptom.getHealingDate());
        assertEquals(FeedbackSource.MANUAL, symptom.getSource());
        assertEquals(7, symptom.getRating());

        ArgumentCaptor<QualitativeFeedback> text = ArgumentCaptor.forClass(QualitativeFeedback.class);
        verify(qualitativeFeedbackRepository).save(text.capture());
        assertEquals("Calmer", text.getValue().getFeedbackText());
        assertEquals(FeedbackType.INTERIM, text.getValue().getFeedbackType());
        assertEquals(FeedbackSource.MANUAL, text.getValue().getSource());
        assertSame(first, text.getValue().getHealingSession());
        // The patient's WhatsApp link is left usable.
        verifyNoInteractions(feedbackLinkRepository);
    }

    @Test
    void manualInterim_withoutAComment_savesOnlyTheRatings() {
        feedbackService.saveManualFeedback(caseId, interim(second, null));

        assertSame(second, savedSymptoms().get(0).getHealingSession());
        verify(qualitativeFeedbackRepository, never()).save(any());
    }

    @Test
    void manualInterim_withoutASession_isRejected() {
        ManualFeedbackRequest noSession = new ManualFeedbackRequest(FeedbackType.INTERIM, null,
                List.of(new SymptomFeedbackRequest(symptomId, 7, "")), "x", null);

        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId, noSession));
        verifyNoInteractions(symptomFeedbackRepository);
    }

    @Test
    void manualInterim_withASessionOfAnotherCase_isRejected() {
        ManualFeedbackRequest foreign = new ManualFeedbackRequest(FeedbackType.INTERIM, UUID.randomUUID(),
                List.of(new SymptomFeedbackRequest(symptomId, 7, "")), null, null);

        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId, foreign));
        verifyNoInteractions(symptomFeedbackRepository);
    }

    @Test
    void manualInterim_withNothingToSave_isRejected() {
        ManualFeedbackRequest empty = new ManualFeedbackRequest(FeedbackType.INTERIM, first.getId(), List.of(), "  ", null);

        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId, empty));
    }

    @Test
    void manualInterim_whenTheSessionAlreadyHasOne_updatesItAndKeepsItsSource() {
        QualitativeFeedback existing = QualitativeFeedback.builder().healingSession(first)
                .feedbackType(FeedbackType.INTERIM).feedbackText("old").source(FeedbackSource.WHATSAPP).build();
        when(qualitativeFeedbackRepository.findByHealingSessionIdAndFeedbackTypeOrderByCreatedAtDesc(
                first.getId(), FeedbackType.INTERIM)).thenReturn(List.of(existing));

        feedbackService.saveManualFeedback(caseId, interim(first, " corrected "));

        verify(qualitativeFeedbackRepository).save(existing);
        assertEquals("corrected", existing.getFeedbackText());
        assertEquals(FeedbackSource.WHATSAPP, existing.getSource());
    }

    @Test
    void manualInterim_updatesASymptomAlreadyRatedInThatSession_andAddsNewOnes() {
        UUID newSymptom = UUID.randomUUID();
        SymptomFeedback rated = SymptomFeedback.builder().healingSession(first).caseSymptomId(symptomId)
                .rating(2).source(FeedbackSource.WHATSAPP).build();
        when(symptomFeedbackRepository.findByHealingSessionId(first.getId())).thenReturn(List.of(rated));

        feedbackService.saveManualFeedback(caseId, new ManualFeedbackRequest(FeedbackType.INTERIM, first.getId(),
                List.of(new SymptomFeedbackRequest(symptomId, 7, ""), new SymptomFeedbackRequest(newSymptom, 5, "")), null, null));

        List<SymptomFeedback> saved = savedSymptoms();
        assertEquals(2, saved.size());
        assertSame(rated, saved.get(0));
        assertEquals(7, rated.getRating());
        assertEquals(FeedbackSource.WHATSAPP, rated.getSource());
        assertEquals(newSymptom, saved.get(1).getCaseSymptomId());
        assertEquals(FeedbackSource.MANUAL, saved.get(1).getSource());
    }

    @Test
    void manualInterim_overItsLimit_isRejected_thoughAFinalCouldHoldIt() {
        String tooLong = "x".repeat(TextLimits.INTERIM_FEEDBACK + 1);

        assertThrows(IllegalArgumentException.class, () ->
                feedbackService.saveManualFeedback(caseId, interim(first, tooLong)));
        verifyNoInteractions(symptomFeedbackRepository);
    }

    @Test
    void manualFeedback_onALockedCase_isRefused() {
        HealingCase locked = HealingCase.builder().build();
        locked.setHealerId(healerId);
        locked.setStatus(CaseStatus.LOCKED);
        when(caseService.findOrThrow(caseId)).thenReturn(locked);

        assertThrows(CaseLockedException.class, () ->
                feedbackService.saveManualFeedback(caseId, interim(first, "x")));
        verifyNoInteractions(symptomFeedbackRepository, qualitativeFeedbackRepository);
    }

    @Test
    void getManualFeedback_returnsEachSessionsInterimAndTheFinal_newestWhenThereAreDuplicates() {
        QualitativeFeedback newest = QualitativeFeedback.builder().feedbackText("newest").build();
        QualitativeFeedback older = QualitativeFeedback.builder().feedbackText("older").build();
        when(qualitativeFeedbackRepository.findByHealingSessionIdAndFeedbackTypeOrderByCreatedAtDesc(
                first.getId(), FeedbackType.INTERIM)).thenReturn(List.of(newest, older));
        when(symptomFeedbackRepository.findByHealingSessionId(first.getId())).thenReturn(List.of(
                SymptomFeedback.builder().caseSymptomId(symptomId).rating(6).build()));
        when(qualitativeFeedbackRepository.findByHealingSession_HealingCase_IdAndFeedbackTypeOrderByCreatedAtDesc(
                caseId, FeedbackType.FINAL)).thenReturn(List.of(QualitativeFeedback.builder().feedbackText("done").build()));

        CaseFeedbackResponse response = feedbackService.getManualFeedback(caseId);

        assertEquals(1, response.interims().size(), "the second session has nothing recorded");
        assertEquals(first.getId(), response.interims().get(0).sessionId());
        assertEquals("newest", response.interims().get(0).feedbackText());
        assertEquals(6, response.interims().get(0).ratings().get(0).rating());
        assertEquals("done", response.finalFeedbackText());
    }

    @Test
    void getManualFeedback_onAnotherHealersCase_isDenied() {
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());

        assertThrows(AccessDeniedException.class, () -> feedbackService.getManualFeedback(caseId));
    }

    @Test
    void whatsappInterim_whenTheSessionAlreadyHasOne_reportsAlreadySubmitted() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);
        when(qualitativeFeedbackRepository.existsByHealingSessionIdAndFeedbackType(second.getId(), FeedbackType.INTERIM))
                .thenReturn(true);

        assertThrows(FeedbackAlreadySubmittedException.class, () -> feedbackService.saveQualitativeFeedback(caseId,
                new QualitativeFeedbackRequest(FeedbackType.INTERIM, "again", "")));
        verify(qualitativeFeedbackRepository, never()).save(any());
    }

    @Test
    void whatsappFinal_whenOneAlreadyExists_reportsAlreadySubmitted() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);
        when(qualitativeFeedbackRepository.findByHealingSession_HealingCase_IdAndFeedbackTypeOrderByCreatedAtDesc(
                caseId, FeedbackType.FINAL)).thenReturn(List.of(QualitativeFeedback.builder().build()));

        assertThrows(FeedbackAlreadySubmittedException.class, () -> feedbackService.saveQualitativeFeedback(caseId,
                new QualitativeFeedbackRequest(FeedbackType.FINAL, "again", "")));
    }

    @Test
    void manualInterim_losingARaceOnANewRating_reportsAlreadySubmitted() {
        when(symptomFeedbackRepository.saveAllAndFlush(anyList())).thenThrow(new DataIntegrityViolationException("dup"));

        assertThrows(FeedbackAlreadySubmittedException.class, () ->
                feedbackService.saveManualFeedback(caseId, interim(second, null)));
    }

    @Test
    void manualInterim_onAnotherHealersCase_isDenied() {
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());

        assertThrows(AccessDeniedException.class, () ->
                feedbackService.saveManualFeedback(caseId, interim(first, "x")));
        verifyNoInteractions(symptomFeedbackRepository, qualitativeFeedbackRepository);
    }

    @Test
    void manualFinal_isOneCommentOnTheLatestSession() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);

        feedbackService.saveManualFeedback(caseId,
                new ManualFeedbackRequest(FeedbackType.FINAL, null, List.of(), "  Fully recovered ", null));

        ArgumentCaptor<QualitativeFeedback> text = ArgumentCaptor.forClass(QualitativeFeedback.class);
        verify(qualitativeFeedbackRepository).save(text.capture());
        assertEquals("Fully recovered", text.getValue().getFeedbackText());
        assertEquals(FeedbackType.FINAL, text.getValue().getFeedbackType());
        assertSame(second, text.getValue().getHealingSession());
        assertEquals(LocalDate.of(2026, 10, 8), text.getValue().getHealingDate());
        verifyNoInteractions(symptomFeedbackRepository);
    }

    @Test
    void manualFinal_whenAFinalAlreadyExists_updatesItWhereItIs() {
        QualitativeFeedback existing = QualitativeFeedback.builder().healingSession(first)
                .feedbackType(FeedbackType.FINAL).feedbackText("old").healingDate(first.getSessionDate()).build();
        when(qualitativeFeedbackRepository.findByHealingSession_HealingCase_IdAndFeedbackTypeOrderByCreatedAtDesc(
                caseId, FeedbackType.FINAL)).thenReturn(List.of(existing));

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done"));

        verify(qualitativeFeedbackRepository).save(existing);
        assertEquals("Done", existing.getFeedbackText());
        assertSame(first, existing.getHealingSession());
    }

    @Test
    void finalSavedWithChosenDate() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done", LocalDate.of(2026, 10, 20)));

        assertEquals(LocalDate.of(2026, 10, 20), savedQualitative().getHealingDate());
    }

    @Test
    void finalDefaultsToLatestSessionDate() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done", null));

        assertEquals(LocalDate.of(2026, 10, 8), savedQualitative().getHealingDate());
    }

    @Test
    void futureFinalDateIsRejected_todayInIndiaIsAccepted() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);

        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId,
                finalFeedback("Done", DeclarationDates.today().plusDays(1))));
        verify(qualitativeFeedbackRepository, never()).save(any());

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done", DeclarationDates.today()));
        assertEquals(DeclarationDates.today(), savedQualitative().getHealingDate());
    }

    @Test
    void editKeepsDateWhenNoneSent() {
        QualitativeFeedback existing = existingFinal(LocalDate.of(2026, 10, 15));

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done", null));

        assertEquals(LocalDate.of(2026, 10, 15), existing.getHealingDate());
    }

    @Test
    void editUpdatesDateWhenSent() {
        QualitativeFeedback existing = existingFinal(LocalDate.of(2026, 10, 15));

        feedbackService.saveManualFeedback(caseId, finalFeedback("Done", LocalDate.of(2026, 10, 22)));

        assertEquals(LocalDate.of(2026, 10, 22), existing.getHealingDate());
    }

    @Test
    void getManualFeedbackReturnsFinalDate() {
        existingFinal(LocalDate.of(2026, 10, 15));

        CaseFeedbackResponse response = feedbackService.getManualFeedback(caseId);

        assertEquals(LocalDate.of(2026, 10, 15), response.finalFeedbackDate());
    }

    @Test
    void manualFinal_needsAComment_andTakesNoRatings() {
        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId, finalFeedback(" ")));
        assertThrows(IllegalArgumentException.class, () -> feedbackService.saveManualFeedback(caseId,
                new ManualFeedbackRequest(FeedbackType.FINAL, null,
                        List.of(new SymptomFeedbackRequest(symptomId, 7, "")), "Done", null)));
        verifyNoInteractions(symptomFeedbackRepository);
    }

    @Test
    void whatsappFeedback_isDatedWithItsSessionAndMarkedWhatsapp() {
        when(sessionService.findLatestByCaseIdOrThrow(caseId)).thenReturn(second);

        feedbackService.saveSymptomFeedback(caseId, List.of(new SymptomFeedbackRequest(symptomId, 4, "")));
        feedbackService.saveQualitativeFeedback(caseId, new QualitativeFeedbackRequest(FeedbackType.FINAL, "Good", ""));

        SymptomFeedback symptom = savedSymptoms().get(0);
        assertEquals(LocalDate.of(2026, 10, 8), symptom.getHealingDate());
        assertEquals(FeedbackSource.WHATSAPP, symptom.getSource());
        ArgumentCaptor<QualitativeFeedback> text = ArgumentCaptor.forClass(QualitativeFeedback.class);
        verify(qualitativeFeedbackRepository).save(text.capture());
        assertEquals(LocalDate.of(2026, 10, 8), text.getValue().getHealingDate());
        assertEquals(FeedbackSource.WHATSAPP, text.getValue().getSource());
    }

    // ── helpers ───────────────────────────────────────────────────────────────

    private ManualFeedbackRequest interim(HealingSession session, String text) {
        return new ManualFeedbackRequest(FeedbackType.INTERIM, session.getId(),
                List.of(new SymptomFeedbackRequest(symptomId, 7, "")), text, null);
    }

    private ManualFeedbackRequest finalFeedback(String text) {
        return finalFeedback(text, null);
    }

    private ManualFeedbackRequest finalFeedback(String text, LocalDate date) {
        return new ManualFeedbackRequest(FeedbackType.FINAL, null, List.of(), text, date);
    }

    private QualitativeFeedback existingFinal(LocalDate date) {
        QualitativeFeedback existing = QualitativeFeedback.builder().healingSession(first)
                .feedbackType(FeedbackType.FINAL).feedbackText("old").healingDate(date).build();
        when(qualitativeFeedbackRepository.findByHealingSession_HealingCase_IdAndFeedbackTypeOrderByCreatedAtDesc(
                caseId, FeedbackType.FINAL)).thenReturn(List.of(existing));
        return existing;
    }

    private QualitativeFeedback savedQualitative() {
        ArgumentCaptor<QualitativeFeedback> captor = ArgumentCaptor.forClass(QualitativeFeedback.class);
        verify(qualitativeFeedbackRepository).save(captor.capture());
        return captor.getValue();
    }

    @SuppressWarnings("unchecked")
    private List<SymptomFeedback> savedSymptoms() {
        ArgumentCaptor<List<SymptomFeedback>> captor = ArgumentCaptor.forClass(List.class);
        verify(symptomFeedbackRepository).saveAllAndFlush(captor.capture());
        assertTrue(!captor.getValue().isEmpty());
        return captor.getValue();
    }

    private static HealingSession session(int number, LocalDate date) {
        HealingSession session = HealingSession.builder().sessionNumber(number).sessionDate(date).build();
        session.setId(UUID.randomUUID());
        return session;
    }
}
