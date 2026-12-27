package com.pranicdoc.cph.healing.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.common.enums.ScanType;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.healing.dto.CaseClosureRequest;
import com.pranicdoc.cph.healing.dto.CaseResponse;
import com.pranicdoc.cph.healing.dto.CaseUpdateRequest;
import com.pranicdoc.cph.healing.dto.JobAckResponse;
import com.pranicdoc.cph.healing.dto.HealingDetailsRequest;
import com.pranicdoc.cph.healing.dto.MedicationRequest;
import com.pranicdoc.cph.healing.mapper.CphCaseMapper;
import org.springframework.test.util.ReflectionTestUtils;
import com.pranicdoc.cph.healing.repository.HealerProtocolUnderstandingRepository;
import com.pranicdoc.cph.healing.mapper.CphCaseMapperImpl;
import com.pranicdoc.cph.healing.mapper.DeclarationMapper;
import com.pranicdoc.cph.healing.mapper.HealingCaseMapper;
import com.pranicdoc.cph.healing.model.*;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.healing.service.impl.CaseService;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.storage.service.StorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.cph.common.exception.InsufficientCreditsException;
import com.pranicdoc.cph.common.exception.CaseLockedException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CaseServiceTest {

    @Mock private CaseRepository caseRepository;
    @Mock private com.pranicdoc.cph.healing.repository.CaseImportRepository caseImportRepository;
    @Mock private com.pranicdoc.cph.healing.service.impl.ProtocolSelectionResolver protocolResolver;
    @Mock private PatientRepository patientRepository;
    @Mock private SecurityContextUtil securityContextUtil;
    @Mock private DeclarationMapper declarationMapper;
    @Mock private HealingCaseMapper healingCaseMapper;
    @Spy  private CphCaseMapper cphCaseMapper = new CphCaseMapperImpl();
    @Mock private HealerProtocolUnderstandingRepository hpuRepository;
    @Mock private MessageService messageService;
    @Mock private PdfJobRepository pdfJobRepository;
    @Mock private StorageService storageService;
    @Mock private NotificationService notificationService;
    @Spy  private ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());
    @Mock private CreditGateService creditGateService;
    @Mock private com.pranicdoc.cph.common.feature.FeatureFlags featureFlags;
    @Mock private com.pranicdoc.cph.review.service.ReviewSubmissionService reviewSubmissionService;
    // D-18: CaseService self-injects its own Spring proxy via ObjectProvider
    // (see CaseService's `self` field javadoc) so postMessageToGeneratePdf's
    // delegated calls cross the @Transactional AOP proxy instead of silently
    // skipping transactionality via self-invocation. In this plain-Mockito
    // unit test there is no real proxy, so self.getObject() is stubbed to
    // return the same @InjectMocks instance (see initSelfProxy() below).
    @Mock private org.springframework.beans.factory.ObjectProvider<CaseService> self;
    // 26-07 Task 2: CaseService.postMessageToGeneratePdf now looks up the case's owning
    // healer to source the credit-boundary clinic-shaped ownerId from the healer bridge.
    @Mock private HealerRepository healerRepository;
    @Mock private com.pranicdoc.cph.auth.service.HealerCacheService healerService;
    @Mock private com.pranicdoc.cph.patient.service.PatientService patientService;
    @Mock private com.pranicdoc.cph.common.http.StorageObjectReader storageObjectReader;
    // The real service: it registers the after-commit publish on the synchronization this test opens.
    @Spy  private com.pranicdoc.cph.common.util.TransactionService transactionService =
            new com.pranicdoc.cph.common.util.TransactionService();

    // Stale-approval dismissal on every case write (case review); verified in DismissalWritePathsTest.
    @Mock
    private com.pranicdoc.cph.review.service.ReviewDismissalService reviewDismissalService;

    @Mock
    private com.pranicdoc.cph.common.security.RecordAccess recordAccess;

    @Mock
    private com.pranicdoc.cph.patient.repository.RegistrationLinkRepository registrationLinkRepository;

    @InjectMocks
    private CaseService caseService;

    @BeforeEach
    void initTransactionSync() {
        TransactionSynchronizationManager.initSynchronization();
    }

    @BeforeEach
    void initSelfProxy() {
        lenient().when(self.getObject()).thenReturn(caseService);
    }

    /**
     * CphCaseMapper field-injects its healer-protocol-understanding repository (Spring does it
     * in the app); the spied mapper here needs one too. No case in this class has notes.
     */
    @BeforeEach
    void initMapperRepositories() {
        lenient().when(hpuRepository.findByHealingCaseId(any())).thenReturn(Optional.empty());
        ReflectionTestUtils.setField(cphCaseMapper, "hpuRepository", hpuRepository);
    }

    @AfterEach
    void clearTransactionSync() {
        TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void postMessageToGeneratePdf_serializesTypedCaseSnapshotPayload() throws Exception {
        UUID caseId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();

        // Build a ChakraReading with canonical fields
        ChakraReading reading = ChakraReading.builder()
                .chakraId(UUID.randomUUID())
                .chakraName("Crown")
                .energyLevel("5")
                .activationLevel("6")
                .notes("test")
                .build();

        ChakraScan scan = ChakraScan.builder()
                .scanType(ScanType.PRE)
                .readings(new ArrayList<>(List.of(reading)))
                .build();

        HealingSession session = HealingSession.builder()
                .sessionNumber(1)
                .sessionDate(LocalDate.now())
                .startTime(LocalTime.of(9, 0))
                .endTime(LocalTime.of(10, 0))
                .scans(new ArrayList<>(List.of(scan)))
                .build();

        // Build CaseClosure with non-null primitives to test null-safe unboxing
        com.pranicdoc.cph.healing.model.CaseClosure closure =
                com.pranicdoc.cph.healing.model.CaseClosure.builder()
                        .closureDate(LocalDate.now())
                        .additionalComments("Healed")
                        .healingCount(3)
                        .isHealingContinued(false)
                        .lastFeedbackDate(LocalDate.now())
                        .build();

        HealingCase healingCase = HealingCase.builder()
                .patientId(patientId)
                .status(CaseStatus.CLOSED)
                .sessions(new ArrayList<>(List.of(session)))
                .closure(closure)
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        // healerId is inherited from TenantEntity (post-26-03) — plain @Builder does not
        // include superclass fields, so set it via the inherited setter after build().
        UUID healerId = UUID.randomUUID();
        healingCase.setHealerId(healerId);
        session.setHealingCase(healingCase);
        healingCase.setDeclaration(declaration(healingCase));

        Patient patient = org.mockito.Mockito.mock(Patient.class);

        // Wire mocks
        doNothing().when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(patient));
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId))
                .thenReturn(Optional.empty());
        // 26-07 D-26-03: jobId prefix is now healer-derived, not tenant-code-derived
        // (the old tenant-code lookup stub was removed — no longer invoked by this path).
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());

        ArgumentCaptor<PdfJobEntity> captor = ArgumentCaptor.forClass(PdfJobEntity.class);
        when(pdfJobRepository.save(captor.capture())).thenAnswer(inv -> inv.getArgument(0));

        // Act
        caseService.postMessageToGeneratePdf(caseId);

        // Parse captured payload
        PdfJobEntity saved = captor.getValue();
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        JsonNode payload = mapper.readTree(saved.getHealingCaseData());

        // PRIMARY DISCRIMINATING ASSERTIONS — prove BUG-03 rewrite happened
        // Old CaseResponse.closure → wire key "closure"
        // New CaseSnapshot.caseClosure → wire key "caseClosure"
        assertNotNull(payload.get("caseClosure"),
                "caseClosure key must be present — proves common-dtos CaseSnapshot was used, not CaseResponse");
        assertNull(payload.get("closure"),
                "closure key must be absent — old CaseResponse serialization emits this key");

        // Secondary: structural validation
        assertNotNull(payload.get("patient"), "patient sibling node must be present");
        assertNotNull(payload.get("healingSession"), "healingSession key must be present (not 'sessions')");
    }

    @Test
    void postMessageToGeneratePdf_approved_proceedsAndSavesJob() {
        UUID caseId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(patientId)
                .status(CaseStatus.DRAFT)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        // healerId is inherited from TenantEntity (post-26-03) — set via inherited setter.
        UUID healerId = UUID.randomUUID();
        healingCase.setHealerId(healerId);
        healingCase.setDeclaration(declaration(healingCase));
        Patient patient = org.mockito.Mockito.mock(Patient.class);

        doNothing().when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(patient));
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.empty());
        // 26-07 D-26-03: jobId prefix is now healer-derived, not tenant-code-derived
        // (the old tenant-code lookup stub was removed — no longer invoked by this path).
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        when(pdfJobRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        caseService.postMessageToGeneratePdf(caseId);

        verify(pdfJobRepository).save(any());
    }

    @Test
    void generatePdf_whileThePreviousPdfIsStillBeingMade_refusesWith409AndQueuesNothing() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(UUID.randomUUID())
                .status(CaseStatus.CLOSED)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        healingCase.setHealerId(UUID.randomUUID());
        healingCase.setDeclaration(declaration(healingCase));
        doNothing().when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(healingCase.getPatientId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(Patient.class)));
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());

        for (JobStatus busy : List.of(JobStatus.PROCESSING, JobStatus.STARTED)) {
            PdfJobEntity running = new PdfJobEntity();
            running.setStatus(busy);
            when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.of(running));

            assertThrows(com.pranicdoc.cph.common.exception.PdfAlreadyInProgressException.class,
                    () -> caseService.postMessageToGeneratePdf(caseId), "status " + busy);
            assertEquals(busy, running.getStatus(), "the running job is left as it is");
        }
        verify(pdfJobRepository, never()).save(any());
    }

    @Test
    void generatePdfAgain_withUnchangedData_requeuesInsteadOfReturningTheOldPdf() {
        UUID caseId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(patientId)
                .status(CaseStatus.CLOSED)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        healingCase.setHealerId(UUID.randomUUID());
        healingCase.setDeclaration(declaration(healingCase));
        doNothing().when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(org.mockito.Mockito.mock(Patient.class)));
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        ArgumentCaptor<PdfJobEntity> saved = ArgumentCaptor.forClass(PdfJobEntity.class);
        when(pdfJobRepository.save(saved.capture())).thenAnswer(inv -> inv.getArgument(0));

        // First generation, then the worker finishes it.
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.empty());
        caseService.postMessageToGeneratePdf(caseId);
        PdfJobEntity done = saved.getValue();
        done.setStatus(JobStatus.COMPLETED);

        // Same data, Generate clicked again: the PDF must be made again (e.g. on a new template).
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.of(done));
        JobAckResponse ack = caseService.postMessageToGeneratePdf(caseId);

        assertEquals(JobStatus.PROCESSING, ack.status());
        assertEquals(done.getJobId(), ack.jobId(), "the case keeps one job row, re-queued");
        assertEquals(JobStatus.DRAFT, done.getStatus(), "queued for the worker again");
        verify(pdfJobRepository, times(2)).save(any());
    }

    /**
     * Cases created before consent existed have no declaration row. Generating their PDF
     * must still work (no healer signature), not fail with "Failed to serialize".
     */
    @Test
    void postMessageToGeneratePdf_caseWithoutDeclaration_savesJobWithoutHealerSignature() throws Exception {
        UUID caseId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(patientId)
                .status(CaseStatus.ACTIVE)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        healingCase.setHealerId(UUID.randomUUID());
        Patient patient = org.mockito.Mockito.mock(Patient.class);

        doNothing().when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(patient));
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.empty());
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        ArgumentCaptor<PdfJobEntity> captor = ArgumentCaptor.forClass(PdfJobEntity.class);
        when(pdfJobRepository.save(captor.capture())).thenAnswer(inv -> inv.getArgument(0));

        caseService.postMessageToGeneratePdf(caseId);

        JsonNode payload = new ObjectMapper().readTree(captor.getValue().getHealingCaseData());
        assertTrue(payload.get("healerSign").isNull());
    }

    @Test
    void postMessageToGeneratePdf_insufficient_throwsAndNeverSavesJob() {
        UUID caseId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(patientId)
                .status(CaseStatus.DRAFT)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        // healerId is inherited from TenantEntity (post-26-03) — set via inherited setter.
        UUID healerId = UUID.randomUUID();
        healingCase.setHealerId(healerId);

        doThrow(new InsufficientCreditsException()).when(creditGateService).checkAndDeduct(any(), any(), any());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));

        assertThrows(InsufficientCreditsException.class,
                () -> caseService.postMessageToGeneratePdf(caseId));

        verify(pdfJobRepository, never()).save(any());
    }

    // --- transport rest: limit, breaker check, charge, save, then send ---

    @SuppressWarnings("unchecked")
    private <T> void restTransport(T dispatcher, Object rateLimiter) {
        var dispatcherProvider = org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        lenient().when(dispatcherProvider.getIfAvailable()).thenReturn(dispatcher);
        var limiterProvider = org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        lenient().when(limiterProvider.getIfAvailable()).thenReturn(rateLimiter);
        ReflectionTestUtils.setField(caseService, "pdfJobDispatcher", dispatcherProvider);
        ReflectionTestUtils.setField(caseService, "pdfJobRateLimiter", limiterProvider);
    }

    private HealingCase uncharged(UUID caseId) {
        HealingCase healingCase = HealingCase.builder()
                .patientId(UUID.randomUUID())
                .status(CaseStatus.DRAFT)
                .sessions(new ArrayList<>())
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>())
                .build();
        healingCase.setHealerId(UUID.randomUUID());
        healingCase.setDeclaration(declaration(healingCase));
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        return healingCase;
    }

    @Test
    void rest_sendsTheJobOnlyAfterItIsChargedAndSaved() {
        var dispatcher = org.mockito.Mockito.mock(com.pranicdoc.cph.healing.pdfjob.PdfJobDispatcher.class);
        var limiter = org.mockito.Mockito.mock(com.pranicdoc.cph.healing.pdfjob.PdfJobRateLimiter.class);
        restTransport(dispatcher, limiter);
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = uncharged(caseId);
        when(caseRepository.findWithSessionsById(caseId)).thenReturn(Optional.of(healingCase));
        when(patientRepository.findById(healingCase.getPatientId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(Patient.class)));
        when(pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(caseId)).thenReturn(Optional.empty());
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        when(pdfJobRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        JobAckResponse ack = caseService.postMessageToGeneratePdf(caseId);

        var order = org.mockito.Mockito.inOrder(limiter, dispatcher, creditGateService, pdfJobRepository);
        order.verify(limiter).check(healingCase.getHealerId());
        order.verify(dispatcher).requireAvailable();
        order.verify(creditGateService).checkAndDeduct(any(), any(), any());
        order.verify(pdfJobRepository).save(any());
        order.verify(dispatcher).dispatch(ack.jobId());
    }

    @Test
    void rest_pdfWorkerUnavailable_failsFastBeforeAnyChargeOrSave() {
        var dispatcher = org.mockito.Mockito.mock(com.pranicdoc.cph.healing.pdfjob.PdfJobDispatcher.class);
        restTransport(dispatcher, null);
        UUID caseId = UUID.randomUUID();
        uncharged(caseId);
        doThrow(new com.pranicdoc.cph.common.exception.ServiceUnavailableException("down"))
                .when(dispatcher).requireAvailable();

        assertThrows(com.pranicdoc.cph.common.exception.ServiceUnavailableException.class,
                () -> caseService.postMessageToGeneratePdf(caseId));

        verifyNoInteractions(creditGateService);
        verify(pdfJobRepository, never()).save(any());
        verify(dispatcher, never()).dispatch(any());
    }

    @Test
    void rest_overTheRateLimit_isRefusedBeforeAnyCharge() {
        var limiter = org.mockito.Mockito.mock(com.pranicdoc.cph.healing.pdfjob.PdfJobRateLimiter.class);
        restTransport(null, limiter);
        UUID caseId = UUID.randomUUID();
        uncharged(caseId);
        doThrow(new com.pranicdoc.cph.common.exception.RateLimitExceededException("slow down"))
                .when(limiter).check(any());

        assertThrows(com.pranicdoc.cph.common.exception.RateLimitExceededException.class,
                () -> caseService.postMessageToGeneratePdf(caseId));

        verifyNoInteractions(creditGateService);
        verify(pdfJobRepository, never()).save(any());
    }

    // --- updateCaseDetails: lab findings merge + medications clear (lab-findings-draft-edit fix round 1) ---

    /**
     * Builds a minimal HealingCase that will pass updateCaseDetails' authorization and
     * protocol-validation checks: healerId matches the mocked current healer, and a
     * non-null HealingDetails is already attached so the "existing details" (else) branch
     * is taken instead of the "new details" branch that would otherwise call the mocked
     * (and unstubbed) healingCaseMapper.toHealingDetails(...) and NPE on the null result.
     */
    private HealingCase buildCaseForUpdate(UUID caseId, UUID healerId, UUID patientId, CaseStatus status,
                                            String existingLabFindingsJson,
                                            List<CaseMedication> existingMedications) {
        HealingDetails existingDetails = new HealingDetails();
        HealingCase entity = HealingCase.builder()
                .patientId(patientId)
                .status(status)
                .healingDetails(existingDetails)
                .symptoms(new ArrayList<>())
                .medications(new ArrayList<>(existingMedications))
                .sessions(new ArrayList<>())
                .build();
        entity.setId(caseId);
        entity.setHealerId(healerId);
        entity.setLabFindings(existingLabFindingsJson);
        existingDetails.setHealingCase(entity);
        return entity;
    }

    private CaseUpdateRequest buildUpdateRequest(UUID caseId, List<MedicationRequest> medications, List<String> labFindings) {
        return buildUpdateRequest(caseId, "Test condition", medications, labFindings);
    }

    /** One chief-complaint row with a valid duration, or a blank row when no problem is given. */
    private static List<com.pranicdoc.cph.healing.dto.ChiefComplaintRequest> complaints(String problem) {
        return List.of(new com.pranicdoc.cph.healing.dto.ChiefComplaintRequest(
                null, problem, 3, com.pranicdoc.cph.common.enums.DurationUnit.MONTHS, null));
    }

    private CaseUpdateRequest buildUpdateRequest(UUID caseId, String medicalCondition,
                                                 List<MedicationRequest> medications, List<String> labFindings) {
        HealingDetailsRequest healingDetailsRequest =
                new HealingDetailsRequest("Test Protocol", "Test Book", "", null);
        return new CaseUpdateRequest(
                caseId,
                complaints(medicalCondition),
                null,
                healingDetailsRequest,
                "Test Protocol",
                "Test Book",
                "",
                "",
                "",
                "",
                false,
                "",
                false,
                "",
                medications,
                labFindings
        );
    }

    private void stubHealerUpdateAuthorization(UUID caseId, UUID healerId, HealingCase entity) {
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(entity));
        when(securityContextUtil.getCurrentRole()).thenReturn("Healer");
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
    }

    @Test
    void updateCaseDetails_existingKeysPlusNewFile_mergesIntoPersistedLabFindings() throws Exception {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        String existingKey = "lab-findings/" + caseId + "/existing-report.pdf";

        HealingCase entity = buildCaseForUpdate(caseId, healerId, patientId, CaseStatus.ACTIVE,
                "[\"" + existingKey + "\"]", List.of());
        stubHealerUpdateAuthorization(caseId, healerId, entity);

        CaseUpdateRequest request = buildUpdateRequest(caseId, null, List.of(existingKey));
        MockMultipartFile newFile = new MockMultipartFile(
                "labFindings", "new-scan.png", "image/png", PNG);

        CaseResponse response = caseService.updateCaseDetails(request, List.of(newFile));

        List<String> persisted = new ObjectMapper()
                .readValue(entity.getLabFindings(), new TypeReference<List<String>>() {});
        assertEquals(2, persisted.size(), "existing key + newly uploaded key must both be persisted");
        assertTrue(persisted.contains(existingKey), "pre-existing key must be retained, not replaced");
        assertTrue(persisted.stream().anyMatch(k -> k.startsWith("lab-findings/" + caseId + "/") && k.endsWith(".png")),
                "newly uploaded file must be appended with a generated key");

        // Response DTO (built from the same persisted column) must reflect the merge too.
        assertEquals(2, response.labFindings().size());
        verify(storageService, times(1)).upload(anyString(), any(byte[].class), anyString());
    }

    @Test
    void updateCaseDetails_emptyExistingKeysNoNewFile_clearsPersistedLabFindings() throws Exception {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();
        String existingKey = "lab-findings/" + caseId + "/existing-report.pdf";

        HealingCase entity = buildCaseForUpdate(caseId, healerId, patientId, CaseStatus.ACTIVE,
                "[\"" + existingKey + "\"]", List.of());
        stubHealerUpdateAuthorization(caseId, healerId, entity);

        // Healer removed the only file and saved with none new — labFindings() sent as [].
        CaseUpdateRequest request = buildUpdateRequest(caseId, null, List.of());

        CaseResponse response = caseService.updateCaseDetails(request, null);

        List<String> persisted = new ObjectMapper()
                .readValue(entity.getLabFindings(), new TypeReference<List<String>>() {});
        assertTrue(persisted.isEmpty(), "explicit empty list must clear previously-persisted lab findings");
        assertTrue(response.labFindings().isEmpty());
        verify(storageService, never()).upload(anyString(), any(byte[].class), anyString());
    }

    @Test
    void updateCaseDetails_nullLabFindingsFieldPlusNewFile_persistsOnlyNewFileKey() throws Exception {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();

        // No pre-existing lab findings on the case, mirroring PatientHealthForm's flow
        // where the JSON labFindings field is never sent (stays null).
        HealingCase entity = buildCaseForUpdate(caseId, healerId, patientId, CaseStatus.ACTIVE, null, List.of());
        stubHealerUpdateAuthorization(caseId, healerId, entity);

        CaseUpdateRequest request = buildUpdateRequest(caseId, null, null);
        MockMultipartFile newFile = new MockMultipartFile(
                "labFindings", "intake-scan.jpg", "image/jpeg", JPEG);

        caseService.updateCaseDetails(request, List.of(newFile));

        List<String> persisted = new ObjectMapper()
                .readValue(entity.getLabFindings(), new TypeReference<List<String>>() {});
        assertEquals(1, persisted.size());
        assertTrue(persisted.get(0).startsWith("lab-findings/" + caseId + "/") && persisted.get(0).endsWith(".jpg"));
    }

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'};
    private static final byte[] PDF = "%PDF-1.7 %rest".getBytes();
    /** An iPhone photo: an ISO media file whose brand is heic. */
    private static final byte[] HEIC = {0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c', 0, 0, 0, 0};

    /** Uploads one lab finding as the healer and returns the key and content type it was stored under. */
    private String[] uploadOne(String name, String declaredType, byte[] bytes) {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        HealingCase entity = buildCaseForUpdate(caseId, healerId, UUID.randomUUID(), CaseStatus.ACTIVE, null, List.of());
        stubHealerUpdateAuthorization(caseId, healerId, entity);
        caseService.updateCaseDetails(buildUpdateRequest(caseId, null, null),
                List.of(new MockMultipartFile("labFindings", name, declaredType, bytes)));
        ArgumentCaptor<String> key = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> type = ArgumentCaptor.forClass(String.class);
        verify(storageService).upload(key.capture(), any(byte[].class), type.capture());
        return new String[] {key.getValue(), type.getValue()};
    }

    @Test
    void labFindings_pdfAndPhoneImagesAreKept_withExtensionAndTypeFromTheirContent() {
        assertArrayEquals(new String[] {".pdf", "application/pdf"}, tail(uploadOne("report.PDF", "application/pdf", PDF)));
        reset(storageService);
        assertArrayEquals(new String[] {".jpg", "image/jpeg"}, tail(uploadOne("IMG_0001", "", JPEG)));
        reset(storageService);
        assertArrayEquals(new String[] {".png", "image/png"}, tail(uploadOne("scan.png", "image/png", PNG)));
        reset(storageService);
        assertArrayEquals(new String[] {".heic", "image/heic"},
                tail(uploadOne("IMG_0002.HEIC", "application/octet-stream", HEIC)));
    }

    private static final byte[] TIFF_LE = {0x49, 0x49, 0x2A, 0x00, 0x08, 0, 0, 0};
    private static final byte[] TIFF_BE = {0x4D, 0x4D, 0x00, 0x2A, 0, 0, 0, 0x08};
    private static final byte[] BMP = {0x42, 0x4D, 0x3A, 0, 0, 0, 0, 0, 0, 0, 0x36, 0, 0, 0, 0x28, 0, 0, 0};
    private static final byte[] AVIF = {0, 0, 0, 0x1C, 'f', 't', 'y', 'p', 'a', 'v', 'i', 'f', 0, 0, 0, 0};

    @Test
    void labFindings_tiffBmpAndAvifScansAreKeptToo() {
        assertArrayEquals(new String[] {".tif", "image/tiff"}, tail(uploadOne("scan.tif", "image/tiff", TIFF_LE)));
        reset(storageService);
        assertArrayEquals(new String[] {".tif", "image/tiff"}, tail(uploadOne("scan.tiff", "image/tiff", TIFF_BE)));
        reset(storageService);
        assertArrayEquals(new String[] {".bmp", "image/bmp"}, tail(uploadOne("xray.bmp", "image/bmp", BMP)));
        reset(storageService);
        assertArrayEquals(new String[] {".avif", "image/avif"}, tail(uploadOne("photo.avif", "image/avif", AVIF)));
    }

    @Test
    void labFindings_theRefusalNamesTheFile() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        HealingCase entity = buildCaseForUpdate(caseId, healerId, UUID.randomUUID(), CaseStatus.ACTIVE, null, List.of());
        stubHealerUpdateAuthorization(caseId, healerId, entity);
        List<org.springframework.web.multipart.MultipartFile> files = List.of(
                new MockMultipartFile("labFindings", "report.pdf", "application/pdf", PDF),
                new MockMultipartFile("labFindings", "C:\\fakepath\\notes.docx", "application/msword",
                        new byte[] {0x50, 0x4B, 0x03, 0x04, 0x77}));

        IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
                () -> caseService.updateCaseDetails(buildUpdateRequest(caseId, null, null), files));

        assertTrue(refused.getMessage().startsWith("notes.docx is not a PDF or an image"), refused.getMessage());
        verify(storageService, never()).upload(anyString(), any(byte[].class), anyString());
    }

    @Test
    void labFindings_theStoredNameAndTypeComeFromTheContentNotTheClient() {
        assertArrayEquals(new String[] {".png", "image/png"}, tail(uploadOne("page.html", "text/html", PNG)));
    }

    @Test
    void labFindings_aFileThatIsNeitherPdfNorImageIsRefusedAndNothingIsStored() {
        for (byte[] bytes : List.of("<html><script>x</script></html>".getBytes(),
                "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(), new byte[0],
                new byte[] {0x50, 0x4B, 0x03, 0x04, 0x77})) {
            UUID caseId = UUID.randomUUID();
            UUID healerId = UUID.randomUUID();
            HealingCase entity = buildCaseForUpdate(caseId, healerId, UUID.randomUUID(), CaseStatus.ACTIVE, null, List.of());
            stubHealerUpdateAuthorization(caseId, healerId, entity);
            MockMultipartFile file = new MockMultipartFile("labFindings", "report.pdf", "application/pdf", bytes);

            assertThrows(IllegalArgumentException.class,
                    () -> caseService.updateCaseDetails(buildUpdateRequest(caseId, null, null), List.of(file)));
        }
        verify(storageService, never()).upload(anyString(), any(byte[].class), anyString());
    }

    /** The key's extension and the stored content type. */
    private static String[] tail(String[] stored) {
        return new String[] {stored[0].substring(stored[0].lastIndexOf('.')), stored[1]};
    }

    @Test
    void updateCaseDetails_medicationsSentAsEmptyList_clearsExistingMedications() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();

        CaseMedication existingMedication = CaseMedication.builder()
                .medicationName("Aspirin")
                .dosage("500mg")
                .build();
        HealingCase entity = buildCaseForUpdate(caseId, healerId, patientId, CaseStatus.ACTIVE,
                null, List.of(existingMedication));
        stubHealerUpdateAuthorization(caseId, healerId, entity);

        // Healer deleted every medication row and saved — medications() sent as [].
        CaseUpdateRequest request = buildUpdateRequest(caseId, List.of(), null);

        caseService.updateCaseDetails(request, null);

        assertTrue(entity.getMedications().isEmpty(),
                "an explicit empty medications list must clear existing medications, not leave them untouched");
    }

    @Test
    void updateCaseDetails_medicationsAbsentFromRequest_leavesExistingMedicationsUntouched() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        UUID patientId = UUID.randomUUID();

        CaseMedication existingMedication = CaseMedication.builder()
                .medicationName("Aspirin")
                .dosage("500mg")
                .build();
        HealingCase entity = buildCaseForUpdate(caseId, healerId, patientId, CaseStatus.ACTIVE,
                null, List.of(existingMedication));
        stubHealerUpdateAuthorization(caseId, healerId, entity);

        // Simulates PatientHealthForm.tsx omitting the medications key entirely when the
        // patient added none (fix round 2) — Jackson deserializes this as null, which must
        // be treated as "don't touch", not as an implicit clear.
        CaseUpdateRequest request = buildUpdateRequest(caseId, null, null);

        caseService.updateCaseDetails(request, null);

        assertEquals(1, entity.getMedications().size(),
                "medications() absent (null) must leave existing medications untouched");
        assertEquals("Aspirin", entity.getMedications().get(0).getMedicationName());
    }

    @Test
    void updateCaseDetails_blankMedicalCondition_isRejectedBeforeAnyMutation() {
        UUID caseId = UUID.randomUUID();
        when(securityContextUtil.getCurrentRole()).thenReturn("Healer");

        // Chief complaint left blank (whitespace only) — the case would otherwise be
        // persisted empty and render as a blank View page.
        CaseUpdateRequest request = buildUpdateRequest(caseId, "   ", null, null);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> caseService.updateCaseDetails(request, null));
        assertTrue(ex.getMessage().toLowerCase().contains("medical diagnosis"),
                "blank medical diagnosis must be rejected with a clear message, was: " + ex.getMessage());
        verify(caseRepository, never()).findById(any());
        verify(healingCaseMapper, never()).toEntity(any(), any());
    }

    @Test
    void updateCaseDetails_patientWithoutSymptoms_isRejectedBeforeAnyMutation() {
        UUID caseId = UUID.randomUUID();
        when(securityContextUtil.getCurrentRole()).thenReturn("PATIENT");

        // Self-registered patient submits a chief complaint but no symptoms.
        CaseUpdateRequest request = buildUpdateRequest(caseId, "Migraine", null, null);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> caseService.updateCaseDetails(request, null));
        assertTrue(ex.getMessage().toLowerCase().contains("symptom"),
                "missing symptoms must be rejected with a clear message, was: " + ex.getMessage());
        verify(caseRepository, never()).findById(any());
        verify(healingCaseMapper, never()).toEntity(any(), any());
    }

    // --- PDF list ---

    @Test
    void completedPdfs_newestUpdatedFirst_soARegeneratedPdfMovesToTheTop() {
        UUID healerId = UUID.randomUUID();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(caseRepository.findAllHealingCaseIdsByHealerId(healerId)).thenReturn(List.of(UUID.randomUUID()));
        when(pdfJobRepository.findByStatusAndHealingCaseIdIn(any(), any(), any(), any(), any()))
                .thenReturn(org.springframework.data.domain.Window.from(List.of(),
                        i -> org.springframework.data.domain.ScrollPosition.keyset()));

        caseService.getCompletedPdfJobs(null, 10);

        ArgumentCaptor<org.springframework.data.domain.Sort> sort =
                ArgumentCaptor.forClass(org.springframework.data.domain.Sort.class);
        verify(pdfJobRepository).findByStatusAndHealingCaseIdIn(any(), any(), any(), any(), sort.capture());
        assertEquals(org.springframework.data.domain.Sort.by(
                        org.springframework.data.domain.Sort.Order.desc("updatedAt"),
                        org.springframework.data.domain.Sort.Order.desc("id")),
                sort.getValue());
    }

    @Test
    void completedPdfs_carryEachCasesReviewStatus_whenReviewIsOn() {
        UUID healerId = UUID.randomUUID();
        UUID caseId = UUID.randomUUID();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(caseRepository.findAllHealingCaseIdsByHealerId(healerId)).thenReturn(List.of(caseId));
        com.pranicdoc.cph.healing.model.PdfJobEntity job = com.pranicdoc.cph.healing.model.PdfJobEntity.builder()
                .healingCaseId(caseId).fileUrl("pdf/a.pdf").build();
        when(pdfJobRepository.findByStatusAndHealingCaseIdIn(any(), any(), any(), any(), any()))
                .thenReturn(org.springframework.data.domain.Window.from(List.of(job),
                        i -> org.springframework.data.domain.ScrollPosition.keyset()));
        when(featureFlags.caseReviewEnabled()).thenReturn(true);
        var status = new com.pranicdoc.cph.review.dto.CaseReviewStatusResponse(caseId, "NOT_SUBMITTED", true, null);
        when(reviewSubmissionService.statusesFor(List.of(caseId))).thenReturn(java.util.Map.of(caseId, status));

        var window = caseService.getCompletedPdfJobs(null, 10);

        assertEquals(status, window.getContent().get(0).review());
    }

    @Test
    void completedPdfs_haveNoReviewStatus_whenReviewIsOff() {
        UUID healerId = UUID.randomUUID();
        UUID caseId = UUID.randomUUID();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(caseRepository.findAllHealingCaseIdsByHealerId(healerId)).thenReturn(List.of(caseId));
        com.pranicdoc.cph.healing.model.PdfJobEntity job = com.pranicdoc.cph.healing.model.PdfJobEntity.builder()
                .healingCaseId(caseId).fileUrl("pdf/a.pdf").build();
        when(pdfJobRepository.findByStatusAndHealingCaseIdIn(any(), any(), any(), any(), any()))
                .thenReturn(org.springframework.data.domain.Window.from(List.of(job),
                        i -> org.springframework.data.domain.ScrollPosition.keyset()));
        when(featureFlags.caseReviewEnabled()).thenReturn(false);

        var window = caseService.getCompletedPdfJobs(null, 10);

        assertNull(window.getContent().get(0).review());
        verify(reviewSubmissionService, never()).statusesFor(any());
    }

    // --- closeCase (V31: CaseStatus.CONTINUED) ---

    private HealingCase buildCaseForClosure(UUID caseId) {
        HealingSession session = HealingSession.builder()
                .sessionNumber(1)
                .sessionDate(LocalDate.now())
                .startTime(LocalTime.of(9, 0))
                .endTime(LocalTime.of(10, 0))
                .build();
        HealingCase healingCase = HealingCase.builder()
                .patientId(UUID.randomUUID())
                .status(CaseStatus.ACTIVE)
                .sessions(new ArrayList<>(List.of(session)))
                .build();
        healingCase.setId(caseId);
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        when(healerService.getName(any())).thenReturn("Test Healer");
        return healingCase;
    }

    @Test
    void closeCase_whenHealingContinued_setsStatusContinuedAndSkipsFinalFeedbackNotification() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        CaseClosureRequest request = new CaseClosureRequest("Feeling better, continuing treatment", true);

        caseService.closeCase(caseId, request);

        assertEquals(CaseStatus.CONTINUED, healingCase.getStatus(),
                "isHealingContinued=true must set status to CONTINUED, not CLOSED");
        assertTrue(healingCase.getClosure().getIsHealingContinued());
        verify(caseRepository).save(healingCase);
        verify(notificationService, never()).sendFinalFeedbackNotification(any());
    }

    @Test
    void closeCase_whenHealingNotContinued_setsStatusClosedAndSendsFinalFeedbackNotification() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        CaseClosureRequest request = new CaseClosureRequest("Fully healed", false);

        caseService.closeCase(caseId, request);

        assertEquals(CaseStatus.CLOSED, healingCase.getStatus(),
                "isHealingContinued=false must set status to CLOSED");
        assertFalse(healingCase.getClosure().getIsHealingContinued());
        verify(caseRepository).save(healingCase);
        verify(notificationService).sendFinalFeedbackNotification(healingCase.getSessions().get(0));
    }

    @Test
    void closeCase_closureDateIsTheLatestSessionDate_notToday() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        healingCase.getSessions().get(0).setSessionDate(LocalDate.of(2026, 3, 1));
        healingCase.getSessions().add(HealingSession.builder().sessionNumber(5)
                .sessionDate(LocalDate.of(2026, 3, 20)).build());
        healingCase.getSessions().add(HealingSession.builder().sessionNumber(2)
                .sessionDate(LocalDate.of(2026, 3, 10)).build());

        caseService.closeCase(caseId, new CaseClosureRequest("Done", false));

        assertEquals(LocalDate.of(2026, 3, 20), healingCase.getClosure().getClosureDate());
        // healing count = the highest healer-entered session number (list order does not matter)
        assertEquals(5, healingCase.getClosure().getHealingCount());
    }

    @Test
    void closeCase_sendsTheFinalFeedbackRequestForTheHighestNumberedSession_whateverTheListOrder() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        HealingSession highest = HealingSession.builder().sessionNumber(7)
                .sessionDate(LocalDate.now()).build();
        // Created in the order 1, 7, 5: after renumbering, the last row is not the latest session.
        healingCase.getSessions().add(highest);
        healingCase.getSessions().add(HealingSession.builder().sessionNumber(5)
                .sessionDate(LocalDate.now()).build());

        caseService.closeCase(caseId, new CaseClosureRequest("Done", false));

        verify(notificationService).sendFinalFeedbackNotification(highest);
    }

    @Test
    void closeCase_rejectsSessionsWithoutANumber_insteadOfFallingBackToTheRowCount() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        healingCase.getSessions().get(0).setSessionNumber(null);

        assertThrows(IllegalArgumentException.class,
                () -> caseService.closeCase(caseId, new CaseClosureRequest("Done", false)));
    }

    @Test
    void closeCase_rejectsASessionWithoutADate() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        healingCase.getSessions().get(0).setSessionDate(null);

        assertThrows(IllegalArgumentException.class,
                () -> caseService.closeCase(caseId, new CaseClosureRequest("Done", false)));
        verify(caseRepository, never()).save(any());
    }

    @Test
    void closeCase_whenClosureAlreadyExists_updatesInPlaceInsteadOfInserting() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);

        caseService.closeCase(caseId, new CaseClosureRequest("First pass, continuing", true));
        CaseClosure firstClosure = healingCase.getClosure();
        assertEquals(CaseStatus.CONTINUED, healingCase.getStatus());

        // Simulates SessionService.activateCaseIfDraftOrContinued flipping the case back
        // to ACTIVE when a new session is logged, then the healer closing it again.
        caseService.closeCase(caseId, new CaseClosureRequest("Second pass, fully healed", false));

        assertSame(firstClosure, healingCase.getClosure(),
                "re-closing a CONTINUED case must reuse the existing CaseClosure row " +
                        "(uq_case_closure_case is one-per-case), not build a new one");
        assertEquals(CaseStatus.CLOSED, healingCase.getStatus());
        assertEquals("Second pass, fully healed", healingCase.getClosure().getAdditionalComments());
        assertFalse(healingCase.getClosure().getIsHealingContinued());
    }

    @Test
    void closeCase_editingAClosedCase_closureDateIsTheLastSessionDateAndDoesNotEmailThePatientAgain() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = buildCaseForClosure(caseId);
        healingCase.setStatus(CaseStatus.CLOSED);
        LocalDate closedOn = LocalDate.of(2026, 9, 1);
        healingCase.setClosure(CaseClosure.builder().healingCase(healingCase)
                .closureDate(closedOn).additionalComments("Fully healed").isHealingContinued(false).build());

        caseService.closeCase(caseId, new CaseClosureRequest("Fully healed, typo fixed", false));

        assertEquals(CaseStatus.CLOSED, healingCase.getStatus());
        assertEquals(healingCase.getSessions().get(0).getSessionDate(), healingCase.getClosure().getClosureDate());
        assertEquals("Fully healed, typo fixed", healingCase.getClosure().getAdditionalComments());
        verify(notificationService, never()).sendFinalFeedbackNotification(any());
    }

    @Test
    void closeCase_withNoSessions_throwsIllegalArgumentException() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = HealingCase.builder()
                .patientId(UUID.randomUUID())
                .status(CaseStatus.DRAFT)
                .sessions(new ArrayList<>())
                .build();
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        CaseClosureRequest request = new CaseClosureRequest("n/a", false);

        assertThrows(IllegalArgumentException.class, () -> caseService.closeCase(caseId, request));
        verify(caseRepository, never()).save(any());
    }

    // ─── create(): a failed declaration must not leave a self-registered patient behind ───

    private com.pranicdoc.cph.healing.dto.CaseCreateRequest createRequest(UUID patientId) {
        return new com.pranicdoc.cph.healing.dto.CaseCreateRequest(patientId,
                new com.pranicdoc.cph.healing.dto.DeclarationRequest(true, false, "Wrong Name", null, null));
    }

    private void stubCreateWithMismatchedSignature(UUID patientId, String role) {
        Patient patient = mock(Patient.class);
        lenient().when(patient.getId()).thenReturn(patientId);
        when(patient.getFirstName()).thenReturn("Asha");
        when(patient.getLastName()).thenReturn("Rao");
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(patient));
        UUID healerId = UUID.randomUUID();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(securityContextUtil.getCurrentRole()).thenReturn(role);
        when(healerService.getName(healerId)).thenReturn("Healer");
        when(declarationMapper.toEntity(any())).thenReturn(
                Declaration.builder().patientSignature("Wrong Name").patientConsent(true).build());
    }

    @Test
    void create_selfRegisteredPatientWhoseDeclarationFails_isDiscardedAndTheErrorStillReachesTheUser() {
        UUID patientId = UUID.randomUUID();
        stubCreateWithMismatchedSignature(patientId, "PATIENT");

        assertThrows(IllegalStateException.class, () -> caseService.create(createRequest(patientId),
                mock(jakarta.servlet.http.HttpServletRequest.class),
                mock(jakarta.servlet.http.HttpServletResponse.class)));

        verify(patientService).discardUnclaimedSelfRegistered(patientId);
        verify(caseRepository, never()).save(any());
    }

    @Test
    void create_aHealersFailedCaseNeverDeletesThePatient() {
        UUID patientId = UUID.randomUUID();
        stubCreateWithMismatchedSignature(patientId, "HEALER");

        assertThrows(IllegalStateException.class, () -> caseService.create(createRequest(patientId),
                mock(jakarta.servlet.http.HttpServletRequest.class),
                mock(jakarta.servlet.http.HttpServletResponse.class)));

        verify(patientService, never()).discardUnclaimedSelfRegistered(any());
    }

    @Test
    void create_aPatientWhoseLinkIsNoLongerOpenWhenTheCaseIsSaved_keepsNoCase() {
        UUID patientId = UUID.randomUUID();
        Patient patient = mock(Patient.class);
        lenient().when(patient.getId()).thenReturn(patientId);
        when(patient.getFirstName()).thenReturn("Asha");
        when(patient.getLastName()).thenReturn("Rao");
        when(patientRepository.findById(patientId)).thenReturn(Optional.of(patient));
        UUID healerId = UUID.randomUUID();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(securityContextUtil.getCurrentRole()).thenReturn("PATIENT");
        when(declarationMapper.toEntity(any())).thenReturn(
                Declaration.builder().patientSignature("Asha Rao").patientConsent(true).build());
        when(caseRepository.save(any(HealingCase.class))).thenAnswer(call -> call.getArgument(0));
        when(securityContextUtil.getCurrentRegUuid()).thenReturn("link-1");
        // Another request already moved the link from IN_PROGRESS to USED.
        when(registrationLinkRepository.markUsed(eq("link-1"), any())).thenReturn(0);

        com.pranicdoc.cph.common.tenant.TenantContext.set(healerId);
        org.springframework.web.server.ResponseStatusException refused;
        try {
            refused = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                    () -> caseService.create(createRequest(patientId),
                            mock(jakarta.servlet.http.HttpServletRequest.class),
                            mock(jakarta.servlet.http.HttpServletResponse.class)));
        } finally {
            com.pranicdoc.cph.common.tenant.TenantContext.clear();
        }

        assertEquals(403, refused.getStatusCode().value());
        verify(patientService).requireOpenRegistrationLink();
    }

    // ─── LOCKED cases: unlocked for one credit, unusable by the healer until then ───

    private HealingCase caseWithStatus(UUID caseId, CaseStatus status) {
        HealingCase healingCase = HealingCase.builder()
                .patientId(UUID.randomUUID())
                .status(status)
                .sessions(new ArrayList<>())
                .build();
        healingCase.setId(caseId);
        healingCase.setHealerId(UUID.randomUUID());
        when(caseRepository.findById(caseId)).thenReturn(Optional.of(healingCase));
        return healingCase;
    }

    @Test
    void unlock_aLockedCase_chargesOneCreditUnderItsIdAndOpensItAsDraft() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.LOCKED);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);

        CaseResponse response = caseService.unlock(caseId);

        verify(creditGateService).checkAndDeduct(healerId, healingCase.getHealerId(), caseId);
        assertEquals(CaseStatus.DRAFT, response.status());
        assertNotNull(healingCase.getCreditChargedAt());
    }

    @Test
    void unlock_aCaseAlreadyUnlocked_chargesNothing() {
        UUID caseId = UUID.randomUUID();
        caseWithStatus(caseId, CaseStatus.DRAFT);

        CaseResponse response = caseService.unlock(caseId);

        verifyNoInteractions(creditGateService);
        assertEquals(CaseStatus.DRAFT, response.status());
    }

    @Test
    void unlock_anImportedCase_chargesOnceUnlessItsPdfPaidAlready() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.CONTINUED);
        when(caseImportRepository.existsByHealingCaseId(caseId)).thenReturn(true);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(pdfJobRepository.existsByHealingCaseId(caseId)).thenReturn(true);

        assertFalse(caseService.unlock(caseId).newSessionNeedsCredit());
        verifyNoInteractions(creditGateService);

        when(pdfJobRepository.existsByHealingCaseId(caseId)).thenReturn(false);
        assertThrows(CaseLockedException.class, () -> caseService.requirePaidForNewSession(healingCase));
        assertEquals(CaseStatus.CONTINUED, caseService.unlock(caseId).status());
        verify(creditGateService).checkAndDeduct(healerId, healingCase.getHealerId(), caseId);
        assertDoesNotThrow(() -> caseService.requirePaidForNewSession(healingCase));
    }

    @Test
    void unlock_whenTheHealerIsKnownToBeOutOfCredits_isRefusedWithoutCallingCreditService() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.LOCKED);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(creditGateService.isExhausted(healerId)).thenReturn(true);

        assertThrows(InsufficientCreditsException.class, () -> caseService.unlock(caseId));

        verify(creditGateService, never()).checkAndDeduct(any(), any(), any());
        assertEquals(CaseStatus.LOCKED, healingCase.getStatus());
    }

    @Test
    void unlock_withoutCredits_leavesTheCaseLocked() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.LOCKED);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(UUID.randomUUID());
        doThrow(new InsufficientCreditsException()).when(creditGateService).checkAndDeduct(any(), any(), any());

        assertThrows(InsufficientCreditsException.class, () -> caseService.unlock(caseId));

        assertEquals(CaseStatus.LOCKED, healingCase.getStatus());
        assertNull(healingCase.getCreditChargedAt());
    }

    @Test
    void aHealerCannotReadOrChangeALockedCase_whicheverEndpointTheyCall() {
        UUID caseId = UUID.randomUUID();
        caseWithStatus(caseId, CaseStatus.LOCKED);
        when(securityContextUtil.getCurrentRole()).thenReturn("HEALER");
        when(caseRepository.existsById(caseId)).thenReturn(true);

        assertThrows(CaseLockedException.class, () -> caseService.getById(caseId));
        assertThrows(CaseLockedException.class, () -> caseService.getCaseSummary(caseId));
        assertThrows(CaseLockedException.class, () -> caseService.addSymptom(caseId,
                new com.pranicdoc.cph.healing.dto.SymptomRequest("Headache", null, null)));
        assertThrows(CaseLockedException.class, () -> caseService.postMessageToGeneratePdf(caseId));
        verifyNoInteractions(creditGateService);
    }

    @Test
    void aPatientCanStillUseTheirLockedCase_toFillInTheirHealthForm() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.LOCKED);
        when(securityContextUtil.getCurrentRole()).thenReturn("PATIENT");

        assertSame(healingCase, caseService.findOrThrow(caseId));
    }

    @Test
    void generatePdf_forACasePaidWhenUnlocked_chargesNothing() {
        UUID caseId = UUID.randomUUID();
        HealingCase healingCase = caseWithStatus(caseId, CaseStatus.CLOSED);
        healingCase.setCreditChargedAt(java.time.Instant.now());
        when(caseRepository.existsById(caseId)).thenReturn(true);
        when(caseRepository.findWithSessionsById(caseId)).thenThrow(new IllegalStateException("stop after the charge"));

        assertThrows(IllegalStateException.class, () -> caseService.postMessageToGeneratePdf(caseId));

        verifyNoInteractions(creditGateService);
    }

    /** Cases reach PDF generation only after consent; the snapshot reads the healer signature. */
    private static Declaration declaration(HealingCase healingCase) {
        return Declaration.builder()
                .healingCase(healingCase)
                .patientConsent(true)
                .healerDeclaration(true)
                .healerSignature("Test Healer")
                .build();
    }


    @Test
    void refreshClosureFromSessionsFollowsEditedSessionNumbersAndDates() {
        com.pranicdoc.cph.healing.model.HealingCase healingCase = com.pranicdoc.cph.healing.model.HealingCase.builder().build();
        com.pranicdoc.cph.healing.model.CaseClosure closure = com.pranicdoc.cph.healing.model.CaseClosure.builder()
                .healingCase(healingCase).healingCount(4).closureDate(java.time.LocalDate.of(2026, 5, 4)).build();
        healingCase.setClosure(closure);
        java.util.List<com.pranicdoc.cph.healing.model.HealingSession> sessions = new java.util.ArrayList<>();
        int[] numbers = {1, 3, 7, 5};
        for (int i = 0; i < 4; i++) {
            com.pranicdoc.cph.healing.model.HealingSession s = new com.pranicdoc.cph.healing.model.HealingSession();
            s.setSessionNumber(numbers[i]);
            s.setSessionDate(java.time.LocalDate.of(2026, 5, 1 + i));
            sessions.add(s);
        }
        healingCase.setSessions(sessions);

        caseService.refreshClosureFromSessions(healingCase);

        org.junit.jupiter.api.Assertions.assertEquals(7, closure.getHealingCount());
        org.junit.jupiter.api.Assertions.assertEquals(java.time.LocalDate.of(2026, 5, 4), closure.getClosureDate());
    }

    /** A download is reached through the case the file belongs to. */
    private void aPdfOfSomeCase(String fileUrl) {
        UUID caseId = UUID.randomUUID();
        when(pdfJobRepository.findFirstByFileUrl(fileUrl)).thenReturn(java.util.Optional.of(
                com.pranicdoc.cph.healing.model.PdfJobEntity.builder().healingCaseId(caseId).fileUrl(fileUrl).build()));
        when(caseRepository.findById(caseId))
                .thenReturn(java.util.Optional.of(com.pranicdoc.cph.healing.model.HealingCase.builder().build()));
    }

    @Test
    void downloadFile_returnsTheBytesFromTheStorageReader() {
        aPdfOfSomeCase("pdf/a.pdf");
        when(storageObjectReader.read("pdf/a.pdf")).thenReturn(new byte[]{7});

        assertArrayEquals(new byte[]{7}, caseService.downloadFile("pdf/a.pdf"));
    }

    @Test
    void downloadFile_aNon200FromStorage_isNotFound() {
        aPdfOfSomeCase("pdf/a.pdf");
        when(storageObjectReader.read("pdf/a.pdf"))
                .thenThrow(com.pranicdoc.cph.common.http.StorageReadException.notOk(404));

        assertThrows(com.pranicdoc.cph.common.exception.ResourceNotFoundException.class,
                () -> caseService.downloadFile("pdf/a.pdf"));
    }

    @Test
    void downloadFile_anIoErrorOrInterrupt_isAnIllegalStateWithTheOldMessages() {
        aPdfOfSomeCase("pdf/io.pdf");
        aPdfOfSomeCase("pdf/int.pdf");
        when(storageObjectReader.read("pdf/io.pdf"))
                .thenThrow(com.pranicdoc.cph.common.http.StorageReadException.io(new java.io.IOException("x")));
        when(storageObjectReader.read("pdf/int.pdf"))
                .thenThrow(com.pranicdoc.cph.common.http.StorageReadException.interrupted(new InterruptedException()));

        assertEquals("Could not read the file from storage",
                assertThrows(IllegalStateException.class, () -> caseService.downloadFile("pdf/io.pdf")).getMessage());
        assertEquals("Interrupted while reading the file from storage",
                assertThrows(IllegalStateException.class, () -> caseService.downloadFile("pdf/int.pdf")).getMessage());
    }
}
