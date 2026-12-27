package com.pranicdoc.cph.healing.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.enums.CaseImportStatus;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.ProtocolType;
import com.pranicdoc.cph.common.enums.ScanType;
import com.pranicdoc.cph.common.exception.CaseLockedException;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.caseimport.CaseImportResultRequest;
import com.pranicdoc.cph.healing.caseimport.CaseImportService;
import com.pranicdoc.cph.healing.caseimport.CaseImportViews;
import com.pranicdoc.cph.healing.caseimport.ReadValue;
import com.pranicdoc.cph.healing.caseimport.ReadValue.Sure;
import com.pranicdoc.cph.healing.dto.CaseResponse;
import com.pranicdoc.cph.healing.dto.UpdateSessionRequest;
import com.pranicdoc.cph.healing.model.CaseImport;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.pdfjob.PdfWorkerClient;
import com.pranicdoc.cph.healing.pdfjob.RetryableDispatchException;
import com.pranicdoc.cph.healing.repository.CaseImportRepository;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.service.impl.CaseService;
import com.pranicdoc.cph.healing.service.impl.SessionService;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ChakraCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.cph.support.TestRedisConfig;
import com.pranicdoc.storage.service.StorageService;
import java.net.URI;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/** An old case from upload to saved case, on a real database, with pdfWorker and the storage stood in for. */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class CaseImportIntegrationTest {

    @MockitoBean private SecurityContextUtil security;
    @MockitoBean private FeatureFlags flags;
    @MockitoBean private HealerCacheService healerNames;
    @MockitoBean private NotificationService notifications;
    @MockitoBean private StorageService storage;
    @MockitoBean private PdfWorkerClient pdfWorker;
    @MockitoBean private CreditGateService credits;

    @Autowired private CaseImportService service;
    @Autowired private CaseService caseService;
    @Autowired private SessionService sessionService;
    @Autowired private CaseImportRepository imports;
    @Autowired private CaseRepository cases;
    @Autowired private PatientRepository patients;
    @Autowired private ProtocolCatalogRepository protocols;
    @Autowired private ChakraCatalogRepository chakras;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;

    private UUID healerId;

    @BeforeEach
    void signIn() throws Exception {
        healerId = UUID.randomUUID();
        actAs(healerId);
        when(security.getCurrentRole()).thenReturn("HEALER");
        when(flags.caseImportEnabled()).thenReturn(true);
        when(healerNames.getName(any())).thenReturn("Asha Rao");
        when(storage.generatePresignedDownloadUrl(anyString()))
                .thenAnswer(call -> URI.create("https://files.test/" + call.getArgument(0)).toURL());
    }

    @AfterEach
    void clearTenant() {
        TenantContext.clear();
    }

    private void actAs(UUID id) {
        TenantContext.set(id);
        when(security.getCurrentHealerId()).thenReturn(id);
        when(security.getCurrentHealerIdOrNull()).thenReturn(id);
    }

    private static MockMultipartFile pdf() {
        return new MockMultipartFile("file", "C:\\scans\\sunita.pdf", "application/pdf", "%PDF-1.7 made up".getBytes());
    }

    private static ReadValue clear(String field, String value) {
        return new ReadValue(field, value, Sure.CLEAR, new ReadValue.Box(2, .1, .2, .3, .03));
    }

    private static CaseImportResultRequest read(int attempt, String phone, Sure phoneSure) {
        List<ReadValue> values = Stream.concat(
                Stream.of(new ReadValue("patient.contact", phone, phoneSure, new ReadValue.Box(2, .1, .2, .3, .03))),
                Map.of("patient.firstName", "Sunita", "patient.lastName", "Patel", "symptom.1", "Headache",
                        "session.1.number", "1", "session.1.date", "2024-06-03", "session.1.score.1", "8",
                        "history.hypertension", "yes").entrySet().stream().map(e -> clear(e.getKey(), e.getValue())))
                .toList();
        return new CaseImportResultRequest(attempt, "READ", 9, values, null);
    }

    private UUID readImport(String phone, Sure sure) {
        UUID id = service.submit(pdf(), true).id();
        service.saveResult(id, read(1, phone, sure));
        return id;
    }

    private static CaseImportViews.Confirmation newPatient() {
        return new CaseImportViews.Confirmation(null, false);
    }

    @Test
    void uploadedReadCheckedAndSavedWithoutAnyMessage() {
        CaseImportViews.Summary sent = service.submit(pdf(), true);
        assertThat(sent.status()).isEqualTo(CaseImportStatus.READING);
        assertThat(sent.fileName()).isEqualTo("sunita.pdf");
        verify(pdfWorker).sendImport(any());

        service.saveResult(sent.id(), read(1, "900000004", Sure.UNSURE));
        assertThat(service.list()).singleElement().matches(row -> row.toCheck() == 1);
        assertThat(service.get(sent.id()).pageImages()).hasSize(9);
        assertThatIllegalArgumentException().isThrownBy(() -> service.confirm(sent.id(), newPatient()))
                .withMessage("1 value still needs your check");

        service.correct(sent.id(), Map.of("patient.contact", "9000000041", "patient.dob", "1971-04-01"));
        CaseImportViews.Saved saved = service.confirm(sent.id(), newPatient());

        tx.executeWithoutResult(status -> {
            HealingCase made = cases.findById(saved.caseId()).orElseThrow();
            assertThat(made.getHealerId()).isEqualTo(healerId);
            assertThat(made.getStatus()).isEqualTo(CaseStatus.ACTIVE);
            assertThat(made.getCreditChargedAt()).isNull();
            assertThat(made.getSessions()).singleElement().matches(s -> s.getSymptomFeedbacks().get(0).getRating() == 2
                    && s.getSymptomFeedbacks().get(0).getCaseSymptomId().equals(made.getSymptoms().get(0).getId()));
            assertThat(made.getMedicalSnapshot().getHypertension()).isTrue();
            assertThat(made.getCreatedAt()).as("dated to when it happened")
                    .isEqualTo(LocalDate.of(2024, 6, 3).atStartOfDay(ZoneOffset.UTC).toInstant());
            assertThat(patients.findById(saved.patientId()).orElseThrow().getDob()).isEqualTo("1971-04-01");
        });
        verifyNoInteractions(notifications);
        CaseImport row = imports.findById(sent.id()).orElseThrow();
        assertThat(row.getResultJson()).isNull();
        assertThat(row.getFileName()).isNull();
        verify(storage, timeout(5000)).delete(row.sourceKey());
        verify(storage, timeout(5000)).delete(row.pageKey(9));

        assertThat(service.confirm(sent.id(), newPatient())).as("a second tap").isEqualTo(saved);
        assertThat(patients.findIdsByHealerId(healerId)).hasSize(1);
    }

    /** The values pdfWorker's own round-trip test reads back from a sheet the app printed. */
    @Test
    void aWholeSheetBecomesAClosedCase() {
        ProtocolCatalog protocol = protocols.saveAndFlush(ProtocolCatalog.builder().name("Migraine-" + healerId)
                .sourceBook("Advanced Pranic Healing").pageNumber(84).protocolType(ProtocolType.PROTOCOL)
                .healerId(healerId).build());
        String code = healerId.toString().substring(0, 8);
        ChakraCatalog basic = chakras.saveAndFlush(
                ChakraCatalog.builder().name("Basic Chakra").code("B" + code).healerId(healerId).build());
        String[] sheet = {"patient.firstName", "Sunita", "patient.lastName", "Patel", "patient.age", "42",
            "patient.gender", "F", "patient.maritalStatus", "MARRIED", "patient.email", "sunita@example.com",
            "patient.contact", "+919000000041", "patient.address", "12 Lake Road, Near the old library",
            "patient.city", "Mysuru", "patient.zip", "570001", "case.signedOn", "2024-06-01",
            "case.condition", "Migraine on the left side", "symptom.1", "Headache", "symptom.2", "Poor sleep",
            "case.details", "Swept twice.\nEnergised last.", "case.basicPg", "42", "case.complementary", "yes",
            "case.complementaryDetails", "Yoga twice a week", "case.infectious", "no",
            "medication.1", "Paracetamol | 500 mg | When needed\nAfter food", "history.diet", "NON_VEGETARIAN",
            "history.exercise", "yes", "history.stress", "yes", "history.notes", "Drinks little water.",
            "session.1.number", "1", "session.1.date", "2024-06-03", "session.1.score.1", "1",
            "session.1.score.2", "2", "session.2.number", "2", "session.2.date", "2024-06-10",
            "session.2.score.1", "2", "scan.1.session", "1", "scan.1.row.1.name", "Basic",
            "scan.1.row.1.energyBefore", "Congested", "scan.1.row.1.activationAfter", "Normal",
            "scan.1.row.15.name", "Back Heel", "scan.1.row.15.energyBefore", "Congested",
            "feedback.1.text", "Slept better.", "feedback.1.session", "1", "feedback.1.date", "2024-06-03",
            "final.text", "No headaches this week.", "final.session", "2", "final.date", "2024-06-10",
            "closing.comments", "The headaches stopped.", "closing.continued", "no", "closing.total", "2",
            "closing.lastFeedbackDate", "2024-06-12"};
        List<ReadValue> values = new ArrayList<>();
        for (int i = 0; i < sheet.length; i += 2) {
            values.add(clear(sheet[i], sheet[i + 1]));
        }
        UUID id = service.submit(pdf(), true).id();
        service.saveResult(id, new CaseImportResultRequest(1, "READ", 9, values, null));
        service.correct(id, Map.of("case.protocols", protocol.getId().toString()));

        UUID caseId = service.confirm(id, newPatient()).caseId();

        tx.executeWithoutResult(status -> {
            HealingCase made = cases.findById(caseId).orElseThrow();
            assertThat(made.getStatus()).isEqualTo(CaseStatus.CLOSED);
            assertThat(made.getBasicBookPg()).as("the sheet's own page box wins").isEqualTo("42");
            assertThat(made.getAdvancedBookPg()).isNull();
            assertThat(made.getHealingDetails().getProtocolName()).contains("Migraine-" + healerId);
            assertThat(made.getHealingDetails().getDetailedProtocol()).isEqualTo("Swept twice.\nEnergised last.");
            assertThat(made.getMedications()).singleElement().matches(m -> m.getMedicationName().equals("Paracetamol")
                    && m.getDosage().equals("500 mg | When needed") && m.getNotes().equals("After food"));
            assertThat(made.getMedicalSnapshot().getExercise()).isEqualTo("YES");
            assertThat(made.getClosure().getClosureDate()).isEqualTo("2024-06-10");
            assertThat(made.getClosure().getLastFeedbackDate()).isEqualTo("2024-06-12");
            HealingSession first = made.getSessions().stream().filter(s -> s.getSessionNumber() == 1).findFirst()
                    .orElseThrow();
            assertThat(first.getSymptomFeedbacks()).extracting(f -> f.getRating()).containsExactlyInAnyOrder(9, 8);
            assertThat(first.getQualitativeFeedbacks()).singleElement()
                    .matches(q -> q.getFeedbackText().equals("Slept better."));
            assertThat(first.getScans()).hasSize(2);
            assertThat(first.getScans()).filteredOn(scan -> scan.getScanType() == ScanType.PRE).singleElement()
                    .matches(scan -> scan.getReadings().get(0).getChakraId().equals(basic.getId())
                            && "Back Heel: Congested".equals(scan.getNotes()));
        });
        verifyNoInteractions(notifications);
    }

    @Test
    void anImportedCaseIsFreeToChangeButANewSessionPaysForItOnce() {
        UUID caseId = service.confirm(readImport("9000000041", Sure.CLEAR), newPatient()).caseId();
        UUID imported = tx.execute(status ->
                cases.findById(caseId).orElseThrow().getSessions().get(0).getId());

        sessionService.update(imported, new UpdateSessionRequest(List.of(), LocalDate.of(2024, 6, 4)));
        assertThat(caseService.getById(caseId).newSessionNeedsCredit()).isTrue();
        assertThatThrownBy(() -> sessionService.create(caseId)).isInstanceOf(CaseLockedException.class)
                .hasMessageContaining("1 credit");
        verifyNoInteractions(credits);

        CaseResponse paid = caseService.unlock(caseId);
        assertThat(paid.newSessionNeedsCredit()).isFalse();
        assertThat(paid.status()).as("it was open already").isEqualTo(CaseStatus.ACTIVE);
        caseService.unlock(caseId);
        verify(credits, times(1)).checkAndDeduct(healerId, healerId, caseId);
        assertThat(sessionService.create(caseId).sessionNumber()).isEqualTo(2);
    }

    @Test
    void aKnownPhoneNumberIsAskedAboutBeforeASecondPatientIsMade() {
        UUID first = service.confirm(readImport("9000000041", Sure.CLEAR), newPatient()).patientId();

        UUID second = readImport("+91 90000 00041", Sure.CLEAR);
        assertThat(service.get(second).samePhone()).singleElement()
                .matches(p -> p.patientId().equals(first) && p.name().equals("Sunita Patel"));
        assertThatThrownBy(() -> service.confirm(second, newPatient())).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("already have a patient");

        assertThat(service.confirm(second, new CaseImportViews.Confirmation(first, false)).patientId()).isEqualTo(first);
        assertThat(patients.findIdsByHealerId(healerId)).containsExactly(first);
    }

    @Test
    void aSaveThatFailsLeavesNothingBehind() {
        UUID id = readImport("9000000041", Sure.CLEAR);
        service.correct(id, Map.of("session.1.date", ""));

        assertThatIllegalArgumentException().isThrownBy(() -> service.confirm(id, newPatient()))
                .withMessage("Healing 1 needs a date");

        assertThat(patients.findIdsByHealerId(healerId)).isEmpty();
        assertThat(service.get(id).status()).isEqualTo(CaseImportStatus.READY);
    }

    @Test
    void anotherHealersImportIsNotThere() {
        UUID id = readImport("9000000041", Sure.CLEAR);
        actAs(UUID.randomUUID());

        assertThatThrownBy(() -> service.get(id)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.confirm(id, newPatient())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.remove(id)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.list()).isEmpty();
    }

    @Test
    void withTheFlagOffThereIsNothingHere() {
        when(flags.caseImportEnabled()).thenReturn(false);
        assertThatThrownBy(() -> service.submit(pdf(), true)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.list()).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void uploadsWithoutAgreementOrThatAreNotPdfsAreRefused() {
        assertThatIllegalArgumentException().isThrownBy(() -> service.submit(pdf(), false));
        assertThatIllegalArgumentException().isThrownBy(() -> service.submit(
                new MockMultipartFile("file", "a.pdf", "application/pdf", "PK zip".getBytes()), true))
                .withMessage("Only a PDF can be imported");
        assertThat(imports.findByHealerId(healerId)).isEmpty();
    }

    @Test
    void anImportPdfWorkerNeverTakesIsTriedAgainThenFails() {
        doThrow(new RetryableDispatchException("busy", null)).when(pdfWorker).sendImport(any());
        UUID id = service.submit(pdf(), true).id();
        assertThat(service.get(id).status()).isEqualTo(CaseImportStatus.QUEUED);

        for (int send = 2; send <= 4; send++) {
            jdbc.update("UPDATE case_import SET updated_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now().minus(Duration.ofMinutes(5))), id);
            service.sweep(Duration.ofMinutes(10), 3);
        }

        verify(pdfWorker, times(3)).sendImport(any());
        assertThat(service.get(id).status()).isEqualTo(CaseImportStatus.FAILED);
        assertThat(service.get(id).failureReason()).isEqualTo("NO_ANSWER");
    }

    @Test
    void anImportNobodyFinishedIsRemovedWithItsFiles() {
        UUID id = readImport("9000000041", Sure.CLEAR);
        jdbc.update("UPDATE case_import SET expires_at = ? WHERE id = ?",
                Timestamp.from(Instant.now().minus(Duration.ofDays(1))), id);

        service.sweep(Duration.ofMinutes(10), 3);

        assertThat(imports.findById(id)).isEmpty();
        verify(storage, timeout(5000)).delete("case-imports/" + id + "/page-1.jpg");
    }

    @Test
    void aLateAnswerToAnEarlierSendIsIgnored() {
        UUID id = service.submit(pdf(), true).id();
        tx.executeWithoutResult(status -> imports.lockById(id).orElseThrow().setAttempt(2));

        service.saveResult(id, read(1, "9000000041", Sure.CLEAR));

        assertThat(service.get(id).status()).isEqualTo(CaseImportStatus.READING);
    }

    @Test
    void aSheetThatCannotBeReadSaysWhy() {
        UUID id = service.submit(pdf(), true).id();
        service.saveResult(id, new CaseImportResultRequest(1, "FAILED", null, null, "UNKNOWN_LAYOUT"));
        assertThat(service.get(id).failureReason()).isEqualTo("UNKNOWN_LAYOUT");

        service.remove(id);
        assertThat(imports.findById(id)).isEmpty();
        verify(storage, timeout(5000)).delete("case-imports/" + id + "/source.pdf");
    }
}
