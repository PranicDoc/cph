package com.pranicdoc.cph.healing.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pranicdoc.cph.analytics.dto.DashboardCase;
import com.pranicdoc.cph.analytics.dto.DashboardPendingReport;
import com.pranicdoc.cph.analytics.dto.DashboardTopProtocol;
import com.pranicdoc.cph.analytics.dto.DashboardTopSymptom;
import com.pranicdoc.cph.analytics.dto.DashboardUpcomingSession;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.auth.service.HealerService;
import com.pranicdoc.cph.common.enums.LinkStatus;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.dto.PageResponse;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.common.exception.CaseLockedException;
import com.pranicdoc.cph.common.exception.ConsentRequiredException;
import com.pranicdoc.cph.common.exception.InsufficientCreditsException;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.http.StorageObjectReader;
import com.pranicdoc.cph.common.http.StorageReadException;
import com.pranicdoc.cph.common.security.CookieUtil;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.RecordAccess;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.util.TransactionService;
import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.cph.healing.service.MessageService;
import com.pranicdoc.cph.healing.service.NotificationService;
import com.pranicdoc.cph.patient.repository.RegistrationLinkRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.security.access.AccessDeniedException;
import com.pranicdoc.cph.healing.dto.*;
import com.pranicdoc.cph.healing.mapper.CphCaseMapper;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.healing.mapper.DeclarationMapper;
import com.pranicdoc.cph.healing.mapper.HealingCaseMapper;
import com.pranicdoc.cph.healing.model.*;
import com.pranicdoc.cph.healing.repository.CaseImportRepository;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.HealingDetailsRepository;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.healing.repository.SymptomFeedbackRepository;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.model.PatientMedicalHistory;
import com.pranicdoc.cph.patient.model.RegistrationLink;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.patient.service.PatientService;
import com.pranicdoc.cph.review.service.ReviewDismissalService;
import com.pranicdoc.cph.review.service.ReviewSubmissionService;
import com.pranicdoc.cph.review.dto.CaseReviewStatusResponse;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import lombok.extern.slf4j.Slf4j;
import com.pranicdoc.storage.service.StorageService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@Slf4j
@RequiredArgsConstructor
@Transactional
public class CaseService {

    private final CaseRepository caseRepository;
    private final CaseImportRepository caseImportRepository;
    private final ProtocolSelectionResolver protocolResolver;
    private final HealerRepository healerRepository;
    private final PatientRepository patientRepository;
    private final SecurityContextUtil securityContextUtil;
    private final RecordAccess recordAccess;
    private final DeclarationMapper declarationMapper;
    private final HealingCaseMapper healingCaseMapper;
    private final CphCaseMapper cphCaseMapper;
    private final MessageService messageService;
    private final PdfJobRepository pdfJobRepository;
    private final StorageService storageService;
    private final EntityManager entityManager;
    private final NotificationService notificationService;
    private final ObjectMapper objectMapper;
    private final CreditGateService creditGateService;
    private final RegistrationLinkRepository registrationLinkRepository;
    private final HealingDetailsRepository healingDetailsRepository;
    private final JwtService jwtService;
    private final CookieUtil cookieUtil;
    private final FeedbackLinkRepository feedbackLinkRepository;
    // D-18: self-injection via ObjectProvider so postMessageToGeneratePdf can
    // invoke validateCaseExists/buildAndEnqueuePdfJob THROUGH the Spring
    // proxy — a plain `this.foo()` call would not cross the @Transactional
    // AOP proxy (self-invocation), silently running without a transaction.
    // ObjectProvider defers bean lookup past construction, avoiding a
    // circular-dependency error from injecting CaseService into itself.
    private final HealerCacheService healerService;
    private final ObjectProvider<CaseService> self;
    private final PatientService patientService;
    private final SymptomFeedbackRepository symptomFeedbackRepository;
    // Every write below that changes an existing case's data dismisses its approved review.
    private final ReviewDismissalService reviewDismissalService;
    private final ReviewSubmissionService reviewSubmissionService;
    private final FeatureFlags featureFlags;
    private final StorageObjectReader storageObjectReader;
    private final TransactionService transactionService;
    // transport rest only (app.pdf-jobs.transport): send the saved job to pdfWorker, and limit
    // generate-PDF requests per healer. Absent under db and kafka, where pdfWorker picks jobs up itself.
    private final ObjectProvider<com.pranicdoc.cph.healing.pdfjob.PdfJobDispatcher> pdfJobDispatcher;
    private final ObjectProvider<com.pranicdoc.cph.healing.pdfjob.PdfJobRateLimiter> pdfJobRateLimiter;

    /**
     * Create case → auto-snapshot PatientMedicalHistory → CaseMedicalSnapshot.
     */
    @Auditable(action = "CREATE_CASE", auditPayload = false)
    @Transactional
    public CaseResponse create(CaseCreateRequest request, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        // Checked before anything else, so a refused session never reaches the clean-up below.
        RegistrationLink link = "PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())
                ? patientService.requireOpenRegistrationLink() : null;
        Patient patient = patientRepository.findById(request.patientId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient", request.patientId()));
        requireMayOpenCaseFor(patient, link);
        try {
            return createCase(patient, request, httpRequest, httpResponse);
        } catch (RuntimeException e) {
            // A patient registering themselves was created one step earlier; if the declaration step
            // fails, remove that record (own transaction) instead of leaving a half-registered patient.
            if ("PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())) {
                try {
                    patientService.discardUnclaimedSelfRegistered(patient.getId());
                } catch (RuntimeException cleanupFailure) {
                    log.warn("Could not discard self-registered patient {} after a failed declaration: {}",
                            patient.getId(), cleanupFailure.toString());
                }
            }
            throw e;
        }
    }

    /**
     * A healer opens cases for their own patients; a registration link only the first case of the patient who
     * registered through it.
     */
    private void requireMayOpenCaseFor(Patient patient, RegistrationLink link) {
        if (!"PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())) {
            recordAccess.requireOwner(patient.getHealerId(), "Patient", patient.getId());
            return;
        }
        boolean anotherHealers = patient.getHealerId() != null
                && !patient.getHealerId().equals(securityContextUtil.getCurrentHealerIdOrNull());
        if (anotherHealers || caseRepository.existsByPatientId(patient.getId())) {
            throw new ResourceNotFoundException("Patient", patient.getId());
        }
        patientService.requireRegisteredThroughOpenLink(link, patient);
    }

    private CaseResponse createCase(Patient patient, CaseCreateRequest request,
                                    HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        boolean exists = caseRepository.existsByPatientIdAndHealerIdAndStatusIn(
                request.patientId(),
                securityContextUtil.getCurrentHealerId(),
                List.of(CaseStatus.LOCKED, CaseStatus.DRAFT)
        );
        if (exists) {
            throw new IllegalStateException("Draft already exists for this patient");
        }
        Declaration declaration = declarationMapper.toEntity(request.declaration());
        // A patient registering themselves signs today; only a healer may enter another date.
        if ("PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())) {
            declaration.setSignedAt(Instant.now());
        }
        String healerName = healerService.getName(securityContextUtil.getCurrentHealerId());
        declaration.setHealerSignature(healerName);
        if(!checkSignature(declaration, patient)) throw new IllegalStateException("Signature Mismatch in declaration");
        HealingCase healingCase = HealingCase.create(
                request.patientId(),
                securityContextUtil.getCurrentHealerId(),
                declaration
        );
        PatientMedicalHistory history = patient.getMedicalHistory();
        if (history != null) {
            CaseMedicalSnapshot.upsert(healingCase, history);
        }
        HealingCase saved = caseRepository.save(healingCase);
        if ("PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())) {
            // A link opens one case: only the request that moves it from IN_PROGRESS to USED may keep its case.
            String regUuid = securityContextUtil.getCurrentRegUuid();
            if (regUuid == null || registrationLinkRepository.markUsed(regUuid, Instant.now()) != 1) {
                throw PatientService.closedRegistrationLink();
            }
            // D-26-04 (PATIENT_CASE half, 26-07): the just-saved HealingCase already carries
            // the real healerId — no extra lookup needed. 26-11 flips the JwtService claim
            // itself to a real healerId claim; this call site already passes that value.
            String patientCaseToken = jwtService.generatePatientCaseToken(
                    saved.getPatientId(), saved.getId(), saved.getHealerId());
            cookieUtil.setPatientCaseSessionCookie(httpResponse, patientCaseToken);
        }
        return toResponse(saved);
    }

    // TODO make this robust like adding actual digital signature in this
    private boolean checkSignature(Declaration declaration, Patient patient) {
        return declaration.getPatientSignature()
                .equals(patient.getFirstName() + " " + patient.getLastName());
    }

    @Transactional(readOnly = true)
    public CaseResponse getById(UUID id) {
        return toResponse(findOrThrow(id));
    }

    /**
     * Patient self-service case read (42-15 / CR-01). {@link #getById} remains the
     * healer-path read and stays a bare lookup — the caller-class matcher in
     * SecurityConfig already restricts /self-service to ROLE_PATIENT. This method adds
     * the record-level ownership check that path was missing: it loads the entity, then
     * requires the JWT-derived patientId/caseId claims to match the LOADED record — never
     * the request parameter — mirroring the reference pattern in {@link
     * #updateCaseDetails}. Fails closed (denies) when either claim is null or the caller's
     * role is not PATIENT, as defence in depth against a future matcher regression.
     */
    @Transactional(readOnly = true)
    public CaseResponse getByIdForSelfService(UUID id) {
        HealingCase entity = loadUnlocked(id);
        String role = securityContextUtil.getCurrentRole();
        if (!"PATIENT".equalsIgnoreCase(role)) {
            throw new AccessDeniedException("Not authorized to view this case");
        }
        UUID tokenPatientId = securityContextUtil.getCurrentPatientId();
        UUID tokenCaseId = securityContextUtil.getCurrentCaseId();
        if (tokenPatientId == null || tokenCaseId == null
                || !entity.getPatientId().equals(tokenPatientId)
                || !entity.getId().equals(tokenCaseId)) {
            throw new AccessDeniedException("Not authorized to view this case");
        }
        return toResponse(entity);
    }

    @Transactional(readOnly = true)
    public PageResponse<CaseResponse> getByPatientId(UUID patientId, Pageable pageable) {
        Patient patient = patientRepository.findById(patientId)
                .orElseThrow(() -> new ResourceNotFoundException("Patient", patientId));
        recordAccess.requireOwner(patient.getHealerId(), "Patient", patientId);
        return PageResponse.from(
                caseRepository.findByPatientId(patientId, pageable).map(this::toResponse));
    }

    // --- Symptoms ---

    @Auditable(action = "ADD_SYMPTOM")
    public void addSymptom(UUID caseId, SymptomRequest request) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = findOrThrow(caseId);
        CaseSymptom symptom = CaseSymptom.builder()
                .healingCase(healingCase)
                .symptomName(request.symptomName())
                .description(request.description())
                .severity(request.severity())
                .addedDate(LocalDate.now())
                .resolved(false)
                .build();
        healingCase.getSymptoms().add(symptom);
        caseRepository.save(healingCase);
        reviewDismissalService.onCaseModified(caseId, "Symptom added");
    }

    @Auditable(action = "RESOLVE_SYMPTOM")
    public void resolveSymptom(UUID caseId, UUID symptomId) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = findOrThrow(caseId);
        healingCase.getSymptoms().stream()
                .filter(s -> s.getId().equals(symptomId))
                .findFirst()
                .ifPresent(s -> {
                    s.setResolved(true);
                    s.setResolvedDate(LocalDate.now());
                });
        caseRepository.save(healingCase);
        reviewDismissalService.onCaseModified(caseId, "Symptom resolved");
    }

    /**
     * Case-symptom read for both the healer-gated route and its patient self-service
     * twin (42-15 / CR-02). {@code CaseSymptom} extends {@code BaseEntity}, not {@code
     * TenantEntity}, and the backing JPQL predicate is FK-id-only with no JOIN to {@code
     * healing_case} — so the Hibernate {@code tenantFilter} never attaches to this query
     * shape. Routing the lookup through {@link #findOrThrow} first (a tenant-filtered
     * {@code HealingCase} read) plus the explicit ownership comparison below IS the
     * record-level control for this method; it is not, and cannot be, the row filter.
     */
    @Auditable(action = "GET_SYMPTOMS_FOR_FEEDBACK")
    @Transactional(readOnly = true)
    public PageResponse<SymptomFeedbackDTO> getSymptomsForFeedback(UUID caseId, Pageable pageable) {
        HealingCase healingCase = loadUnlocked(caseId);
        String role = securityContextUtil.getCurrentRole();
        if ("PATIENT".equalsIgnoreCase(role)) {
            UUID tokenCaseId = securityContextUtil.getCurrentCaseId();
            UUID tokenPatientId = securityContextUtil.getCurrentPatientId();
            if (tokenCaseId == null || !healingCase.getId().equals(tokenCaseId)) {
                throw new AccessDeniedException("Not authorized to view this case");
            }
            if (tokenPatientId != null && !healingCase.getPatientId().equals(tokenPatientId)) {
                throw new AccessDeniedException("Not authorized to view this case");
            }
        } else {
            if (!healingCase.getHealerId().equals(securityContextUtil.getCurrentHealerId())) {
                throw new AccessDeniedException("Case does not belong to you");
            }
        }
        return PageResponse.from(caseRepository.findAllSymptomsByCaseId(healingCase.getId(), pageable));
    }

    // --- Medications ---

    @Auditable(action = "ADD_MEDICATION")
    public void addMedication(UUID caseId, MedicationRequest request) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = findOrThrow(caseId);
        CaseMedication medication = CaseMedication.builder()
                .healingCase(healingCase)
                .medicationName(request.medicationName())
                .dosage(request.dosage())
                .morningDose(Boolean.TRUE.equals(request.morningDose()))
                .afternoonDose(Boolean.TRUE.equals(request.afternoonDose()))
                .nightDose(Boolean.TRUE.equals(request.nightDose()))
                .notes(request.notes())
                .build();
        healingCase.getMedications().add(medication);
        caseRepository.save(healingCase);
        reviewDismissalService.onCaseModified(caseId, "Medication added");
    }

    // --- Declaration ---

    @Auditable(action = "SIGN_DECLARATION")
    public void signDeclaration(UUID caseId, DeclarationRequest request) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = findOrThrow(caseId);
        Declaration declaration = Declaration.builder()
                .healingCase(healingCase)
                .patientConsent(request.patientConsent())
                .healerDeclaration(request.healerDeclaration())
                .signedAt(DeclarationDates.parseSignedAt(request.signedAt()))
                .patientSignature(request.patientSignature())
                .healerSignature(request.healerSignature())
                .build();
        healingCase.setDeclaration(declaration);
        caseRepository.save(healingCase);
        reviewDismissalService.onCaseModified(caseId, "Declaration signed");
    }

    // --- Case Closure ---

    @Auditable(action = "CLOSE_CASE")
    public void closeCase(UUID caseId, CaseClosureRequest request) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = findOrThrow(caseId);
        List<HealingSession> sessions = healingCase.getSessions();
        if (sessions.isEmpty()) {
            throw new IllegalArgumentException("Cannot close a case with no recorded sessions");
        }
        UUID currentHealerId = securityContextUtil.getCurrentHealerId();
        String healerName = healerService.getName(currentHealerId);
        // Session numbers are healer-entered, so the count is the highest number, not the row count.
        int healingCount = highestSessionNumber(sessions);
        if (sessions.stream().anyMatch(x -> x.getSessionDate() == null)) {
            throw new IllegalArgumentException("Cannot close a case: every session needs a session date");
        }
        LocalDate lastSessionDate = sessions.stream()
                .map(HealingSession::getSessionDate)
                .max(LocalDate::compareTo)
                .orElseThrow();
        // The latest session is the highest-numbered one; the list order is not reliable once numbers are edited.
        HealingSession lastSession = sessions.stream()
                .max(Comparator.comparing(HealingSession::getSessionNumber, Comparator.nullsFirst(Comparator.naturalOrder())))
                .orElseThrow();
        LocalDate lastFeedbackDate = lastSession.getQualitativeFeedbacks()
                .stream()
                .map(QualitativeFeedback::getCreatedAt)
                .filter(Objects::nonNull)
                .map(instant -> instant.atZone(ZoneId.systemDefault()).toLocalDate())
                .max(LocalDate::compareTo)
                .orElse(null);
        // A case previously closed with isHealingContinued=true already has a CaseClosure
        // row (uq_case_closure_case is one-per-case) -- reuse and update it instead of
        // building a fresh entity, which would violate that unique constraint on re-close.
        CaseClosure closure = healingCase.getClosure();
        if (closure == null) {
            closure = CaseClosure.builder().healingCase(healingCase).build();
            healingCase.setClosure(closure);
        }
        // Saving the closure again without changing the outcome is an edit: keep the date the case
        // was closed on, and don't send the patient the final feedback request a second time.
        CaseStatus newStatus = request.isHealingContinued() ? CaseStatus.CONTINUED : CaseStatus.CLOSED;
        boolean isEdit = healingCase.getStatus() == newStatus;
        // The closure date is the date of the last healing session (always recomputed, so an
        // edited/deleted session is reflected). No "today" fallback: a missing date is an error.
        closure.setClosureDate(lastSessionDate);
        closure.setAdditionalComments(request.additionalComments());
        closure.setHealingCount(healingCount);
        closure.setIsHealingContinued(request.isHealingContinued());
        closure.setLastFeedbackDate(lastFeedbackDate);
        closure.setHealerSignature(healerName);
        closure.setClosedBy(currentHealerId);
        healingCase.setStatus(newStatus);
        caseRepository.save(healingCase);
        reviewDismissalService.onCaseModified(caseId, "Case closure edited");
        if (newStatus == CaseStatus.CLOSED && !isEdit) {
            notificationService.sendFinalFeedbackNotification(lastSession);
        }
    }

    /** The highest healer-entered session number (never the row count); every session must have one. */
    static int highestSessionNumber(List<HealingSession> sessions) {
        return sessions.stream()
                .map(HealingSession::getSessionNumber)
                .filter(Objects::nonNull)
                .max(Integer::compareTo)
                .orElseThrow(() -> new IllegalArgumentException("Cannot close a case: its sessions have no session number"));
    }

    /**
     * After a session is added, edited or deleted on a case that already has a closure, bring the
     * closure's healing count and date back in line so the case summary and the next PDF never show
     * a stale value (they are otherwise only recomputed when the closure is saved again).
     */
    public void refreshClosureFromSessions(HealingCase healingCase) {
        CaseClosure closure = healingCase.getClosure();
        List<HealingSession> sessions = healingCase.getSessions();
        if (closure == null || sessions == null || sessions.isEmpty()) return;
        if (sessions.stream().anyMatch(s -> s.getSessionNumber() == null || s.getSessionDate() == null)) return;
        closure.setHealingCount(highestSessionNumber(sessions));
        closure.setClosureDate(sessions.stream().map(HealingSession::getSessionDate).max(LocalDate::compareTo).orElseThrow());
        caseRepository.save(healingCase);
    }

    @Auditable(action = "DELETE_CASE")
    public void softDelete(UUID id) {
        caseRepository.lockRow(id);
        HealingCase healingCase = caseRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", id));
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", id);
        healingCase.softDelete();
        caseRepository.save(healingCase);
    }

    // --- Consent check (used by other services) ---

    public void requireConsent(UUID caseId) {
        HealingCase healingCase = findOrThrow(caseId);
        if (healingCase.getDeclaration() == null || !healingCase.getDeclaration().isPatientConsent()) {
            throw new ConsentRequiredException();
        }
    }

    /** Loads a case for use; a healer cannot use a case until it is unlocked (see {@link #unlock}). */
    public HealingCase findOrThrow(UUID id) {
        return requireUnlocked(loadOwned(id));
    }

    /** The caller's case, locked or not: for reads that do not use it. */
    public HealingCase loadOwned(UUID id) {
        HealingCase healingCase = caseRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", id));
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", id);
        return healingCase;
    }

    /** For the patient routes, which compare the link's claims with the case themselves. */
    private HealingCase loadUnlocked(UUID id) {
        return requireUnlocked(caseRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", id)));
    }

    // A patient fills in their own health form while the case is still locked; everyone else waits
    // for the healer to unlock it, whichever endpoint they call.
    private HealingCase requireUnlocked(HealingCase healingCase) {
        if (healingCase.getStatus() == CaseStatus.LOCKED
                && !"PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())) {
            throw new CaseLockedException();
        }
        return healingCase;
    }

    /**
     * Unlocks a new case for one credit; it becomes a DRAFT the healer can work on. Unlocking a
     * case that is already unlocked charges nothing. An imported case is open from the start, so for it
     * this pays for the sessions still to come and its status stays. Same shape as {@link #postMessageToGeneratePdf}:
     * no transaction is held during the credit-service call (D-18).
     */
    @Auditable(action = "UNLOCK_CASE")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public CaseResponse unlock(UUID caseId) {
        HealingCase healingCase = loadOwned(caseId);
        if (healingCase.getStatus() == CaseStatus.LOCKED || isUnpaidImport(healingCase)) {
            UUID healerId = securityContextUtil.getCurrentHealerId();
            if (creditGateService.isExhausted(healerId)) {
                throw new InsufficientCreditsException();
            }
            creditGateService.checkAndDeduct(healerId, healingCase.getHealerId(), caseId);
        }
        return self.getObject().markUnlocked(caseId);
    }

    @Transactional
    public CaseResponse markUnlocked(UUID caseId) {
        caseRepository.lockRow(caseId);
        HealingCase healingCase = caseRepository.findById(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", caseId));
        if (healingCase.getStatus() == CaseStatus.LOCKED) {
            healingCase.unlock();
        } else if (isUnpaidImport(healingCase)) {
            healingCase.setCreditChargedAt(Instant.now());
        }
        return toResponse(healingCase);
    }

    /**
     * What an import brought over is free to keep and change. A new session is not: the case is paid for
     * first, once, like any other case (see {@link #unlock}).
     */
    public void requirePaidForNewSession(HealingCase healingCase) {
        if (isUnpaidImport(healingCase)) {
            throw new CaseLockedException("Adding a session to an imported case uses 1 credit");
        }
    }

    /** A PDF is only ever made once the case was charged, so an import that has one is paid for. */
    private boolean isUnpaidImport(HealingCase healingCase) {
        return healingCase.getStatus() != CaseStatus.LOCKED && healingCase.getCreditChargedAt() == null
                && caseImportRepository.existsByHealingCaseId(healingCase.getId())
                && !pdfJobRepository.existsByHealingCaseId(healingCase.getId());
    }

    /**
     * {@link #findOrThrow} that also row-locks the case ({@code SELECT ... FOR UPDATE}) until the
     * caller's transaction ends -- the same single query, no extra round trip. Session creation
     * loads the case this way before numbering, so two concurrent submits for one case are
     * serialised; other cases and plain reads are not blocked.
     */
    public HealingCase findAndLockOrThrow(UUID id) {
        HealingCase healingCase = entityManager.find(HealingCase.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (healingCase == null) {
            throw new ResourceNotFoundException("HealingCase", id);
        }
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", id);
        return requireUnlocked(healingCase);
    }

    @Transactional(readOnly = true)
    public CaseSummaryResponse getCaseSummary(UUID healingCaseId) {
        HealingCase healingCase = findOrThrow(healingCaseId);
        Patient patient = patientRepository.findById(healingCase.getPatientId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient", healingCase.getPatientId()));
        return new CaseSummaryResponse(
                patient.getFirstName(), patient.getLastName(),
                patient.getDob(), patient.getGender(), patient.getMaritalStatus(),
                patient.getContact(), patient.getOccupation(),
                healingCase.getId(), healingCase.getMedicalCondition(), healingCase.getChiefComplaints(),
                parseLabFindingKeys(healingCase.getLabFindings()),
                healingCase.getComplementaryTreatments(), healingCase.getComplementaryDetails(),
                healingCase.getInfectiousIllness(), healingCase.getInfectiousDetails(),
                healingCase.getBasicBookPg(), healingCase.getAdvancedBookPg(),
                healingCase.getPsychotherapyPg(),
                healingCase.getCreatedAt(),
                healingCase.getDeclaration() == null ? null
                        : DeclarationDates.toDate(healingCase.getDeclaration().getSignedAt()),
                healingCase.getMedicalSnapshot(),
                healingCase.getSymptoms(),
                healingCase.getMedications(),
                healingCase.getSessions().stream()
                        .sorted(Comparator.comparingInt(HealingSession::getSessionNumber))
                        .toList(),
                healingCase.getClosure()
        );
    }

    private static final Pattern LAB_FINDING_KEY = Pattern.compile("lab-findings/([0-9a-fA-F-]{36})/[^/]+");

    /** The case whose folder a lab finding key sits in, or null for any other key. */
    private static UUID labFindingCaseId(String key) {
        Matcher matcher = LAB_FINDING_KEY.matcher(key);
        return matcher.matches() ? UUID.fromString(matcher.group(1)) : null;
    }

    /** The files a save keeps must already be on the case or in its folder: a key is how a file is read. */
    private void requireOwnLabFindings(HealingCase healingCase, List<String> keys) {
        if (keys == null) return;
        List<String> present = parseLabFindingKeys(healingCase.getLabFindings());
        if (!keys.stream().allMatch(key -> present.contains(key)
                || healingCase.getId().equals(labFindingCaseId(key)))) {
            throw new IllegalArgumentException("A lab finding does not belong to this case");
        }
    }

    /** A stored file is reached through its case: one of its lab findings, or its generated PDF. */
    private void requireFileAccess(String fileUrl) {
        UUID caseId = labFindingCaseId(fileUrl);
        if (caseId == null) {
            caseId = pdfJobRepository.findFirstByFileUrl(fileUrl).map(PdfJobEntity::getHealingCaseId)
                    .orElseThrow(() -> new ResourceNotFoundException("File", fileUrl));
        }
        HealingCase healingCase = caseRepository.findById(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("File", fileUrl));
        recordAccess.requireOwner(healingCase.getHealerId(), "File", fileUrl);
    }

    private List<String> parseLabFindingKeys(String labFindings) {
        if (labFindings == null || labFindings.isBlank()) return List.of();
        try {
            return objectMapper.readValue(labFindings, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            log.warn("Stored lab finding keys could not be read: {}", e.getClass().getSimpleName());
            return List.of();
        }
    }

    private CaseResponse toResponse(HealingCase c) {
        return new CaseResponse(
                c.getId(), c.getPatientId(), c.getHealerId(),
                c.getMedicalCondition(), c.getChiefComplaints(), c.getHealingDetails(), parseLabFindingKeys(c.getLabFindings()),
                c.getComplementaryTreatments(), c.getComplementaryDetails(),
                c.getInfectiousIllness(), c.getInfectiousDetails(),
                c.getBasicBookPg(), c.getAdvancedBookPg(), c.getPsychotherapyPg(),
                c.getStatus(), c.getCreatedAt(), c.getUpdatedAt(), c.getMedicalSnapshot(),
                c.getSessions().stream().sorted(
                        Comparator.comparingInt(HealingSession::getSessionNumber)).toList(),
                c.getSymptoms(),
                c.getMedications(),
                c.getClosure(),
                isUnpaidImport(c)
        );
    }

    @Auditable(action = "UPDATE_CASE", auditPayload = false)
    @Transactional
    public CaseResponse updateCaseDetails(CaseUpdateRequest caseUpdateRequest, List<MultipartFile> labFindings) {
        if (!securityContextUtil.getCurrentRole().equalsIgnoreCase("Patient")
                && !namesAProtocol(caseUpdateRequest.healingDetails())) {
            throw new IllegalArgumentException("No valid protocol found");
        }
        // A case saved with no chief complaint renders as a blank View page later — reject
        // it here so an empty session can never be persisted, regardless of client.
        List<ChiefComplaintRequest> complaintRows = ChiefComplaintRules.validRows(caseUpdateRequest.chiefComplaints());
        // Self-registered patients complete their own case details, so the mandatory
        // fields are enforced here too — the health form's checks are UI-only.
        if ("PATIENT".equalsIgnoreCase(securityContextUtil.getCurrentRole())
                && (caseUpdateRequest.symptoms() == null || caseUpdateRequest.symptoms().isEmpty())) {
            throw new IllegalArgumentException("At least one symptom is required");
        }
        caseRepository.lockRow(caseUpdateRequest.healingCaseId());
        HealingCase entity = requireUnlocked(caseRepository.findById(caseUpdateRequest.healingCaseId())
                .orElseThrow(() -> new ResourceNotFoundException("Healing Case not found")));
        String role = securityContextUtil.getCurrentRole();
        if ("PATIENT".equalsIgnoreCase(role)) {
            UUID tokenPatientId = securityContextUtil.getCurrentPatientId();
            UUID tokenCaseId = securityContextUtil.getCurrentCaseId();
            if (!entity.getPatientId().equals(tokenPatientId) || !entity.getId().equals(tokenCaseId)) {
                throw new AccessDeniedException("Not authorized to update this case");
            }
            // The health form is filled in before the healer starts on the case (LOCKED, or DRAFT once
            // unlocked); after that only the healer changes it.
            if (entity.getStatus() != CaseStatus.LOCKED && entity.getStatus() != CaseStatus.DRAFT) {
                throw new AccessDeniedException("Not authorized to update this case");
            }
        } else {
            if (!entity.getHealerId().equals(securityContextUtil.getCurrentHealerId())) {
                throw new AccessDeniedException("Case does not belong to you");
            }
        }
        requireOwnLabFindings(entity, caseUpdateRequest.labFindings());
        healingCaseMapper.toEntity(caseUpdateRequest, entity);
        ChiefComplaintRules.apply(entity, complaintRows);
        // The complaint as one block of text ("problem since 3 months" per line) for readers of the old field.
        entity.setMedicalCondition(ChiefComplaintRules.summary(entity.getChiefComplaints()));
        if(caseUpdateRequest.symptoms() != null && !caseUpdateRequest.symptoms().isEmpty()) {
            // Keep the symptoms that stay (same id), so feedback already given on them keeps pointing at them;
            // feedback on a symptom the edit removed has nothing left to refer to, so it goes with it.
            List<UUID> removedSymptomIds =
                    CaseSymptomSync.apply(entity, caseUpdateRequest.symptoms(), healingCaseMapper::toSymptom);
            if (!removedSymptomIds.isEmpty()) {
                symptomFeedbackRepository.deleteByCaseSymptomIdIn(removedSymptomIds);
            }
        }
        if(caseUpdateRequest.medications() != null) {
            entity.getMedications().clear();
            for(MedicationRequest medicationRequest : caseUpdateRequest.medications()) {
                CaseMedication medication = healingCaseMapper.toMedication(medicationRequest);
                medication.setHealingCase(entity);
                entity.getMedications().add(medication);
            }
        }
        // A patient's form may leave the healing details out; a healer's cannot (no protocol, rejected above).
        if (caseUpdateRequest.healingDetails() != null) {
            applyHealingDetails(entity, caseUpdateRequest.healingDetails());
        }
        if (caseUpdateRequest.labFindings() != null || (labFindings != null && !labFindings.isEmpty())) {
            List<String> keys = caseUpdateRequest.labFindings() != null
                    ? new ArrayList<>(caseUpdateRequest.labFindings())
                    : new ArrayList<>();
            if (labFindings != null) {
                // Every file is checked before any is stored, so a refused one leaves nothing behind.
                List<byte[]> contents = new ArrayList<>();
                List<LabFindingType> types = new ArrayList<>();
                for (MultipartFile file : labFindings) {
                    byte[] bytes = readUpload(file);
                    contents.add(bytes);
                    types.add(LabFindingType.of(bytes).orElseThrow(() -> new IllegalArgumentException(
                            displayName(file) + " is not a PDF or an image (" + LabFindingType.NAMES
                                    + ") and was not saved")));
                }
                for (int i = 0; i < contents.size(); i++) {
                    LabFindingType type = types.get(i);
                    String key = "lab-findings/" + entity.getId() + "/" + UUID.randomUUID() + type.extension;
                    try {
                        storageService.upload(key, contents.get(i), type.contentType);
                    } catch (Exception e) {
                        throw new RuntimeException("Failed to upload lab finding", e);
                    }
                    keys.add(key);
                }
            }
            try {
                entity.setLabFindings(objectMapper.writeValueAsString(keys));
            } catch (Exception e) {
                throw new RuntimeException("Failed to persist lab findings", e);
            }
        }
        if(securityContextUtil.getCurrentRole().equalsIgnoreCase("Healer")
            && CaseStatus.DRAFT.equals(entity.getStatus())
            && entity.getHealerId() == null
            && securityContextUtil.getCurrentHealerId() != null
        ) {
            entity.setHealerId(securityContextUtil.getCurrentHealerId());
        }
        if(!securityContextUtil.getCurrentRole().equalsIgnoreCase("Patient")
                && CaseStatus.DRAFT.equals(entity.getStatus())) {
            entity.setStatus(CaseStatus.ACTIVE);
        }
        reviewDismissalService.onCaseModified(entity.getId(),
                "PATIENT".equalsIgnoreCase(role) ? "Patient updated their health form" : "Case details edited");
        return toResponse(entity);
    }

    /** The uploaded file's own name, without any folder the browser sent, for telling the user which file. */
    private static String displayName(MultipartFile file) {
        String name = file.getOriginalFilename();
        if (name == null || name.isBlank()) return "A file";
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1).strip();
        if (name.isEmpty()) return "A file";
        return name.length() > 100 ? name.substring(0, 100) + "..." : name;
    }

    private static byte[] readUpload(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException("Failed to read lab finding", e);
        }
    }

    private void applyHealingDetails(HealingCase entity, HealingDetailsRequest request) {
        HealingDetails existingDetails = entity.getHealingDetails();
        String previousProtocolName = existingDetails == null ? null : existingDetails.getProtocolName();
        List<SelectedProtocol> previousProtocols = existingDetails == null ? null : existingDetails.getProtocols();
        if (existingDetails == null) {
            HealingDetails newDetails = healingCaseMapper.toHealingDetails(request);
            newDetails.setHealingCase(entity);
            if (newDetails.getTreatmentSteps() != null) {
                for (TreatmentStep step : newDetails.getTreatmentSteps()) {
                    step.setHealingDetails(newDetails);
                }
            }
            entity.setHealingDetails(newDetails);
        } else {
            healingCaseMapper.updateHealingDetails(request, existingDetails);
            if (request.treatmentSteps() != null) {
                existingDetails.getTreatmentSteps().clear();
                for (TreatmentStepRequest stepReq : request.treatmentSteps()) {
                    TreatmentStep step = healingCaseMapper.toTreatmentStep(stepReq);
                    step.setHealingDetails(existingDetails);
                    existingDetails.getTreatmentSteps().add(step);
                }
            }
        }
        List<SelectedProtocol> requested = request.protocols();
        List<SelectedProtocol> picked = requested == null
                ? null
                : protocolResolver.resolve(entity.getHealerId(), requested, previousProtocols);
        entity.getHealingDetails().recordProtocols(picked, previousProtocolName);
        // With nothing picked, the page boxes are whatever the request carries.
        if (picked != null && !picked.isEmpty()) protocolResolver.applyPageBoxes(entity, picked);
    }

    private static boolean namesAProtocol(HealingDetailsRequest details) {
        if (details == null) return false;
        return (details.protocols() != null && !details.protocols().isEmpty())
                || (details.protocolName() != null && !details.protocolName().isBlank())
                || (details.detailedProtocol() != null && !details.detailedProtocol().isBlank());
    }

    @Auditable(action = "GET_ALL_PDF")
    @Transactional(readOnly = true)
    public Window<PdfJobDTO> getCompletedPdfJobs(ScrollPosition scrollPosition, int limitSize) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        List<UUID> healingCaseIds = caseRepository.findAllHealingCaseIdsByHealerId(healerId);
        if (healingCaseIds.isEmpty()) {
            return Window.from(Collections.emptyList(), value -> ScrollPosition.keyset());
        }
        // Most recently generated first: a regenerated PDF reuses its job row, so createdAt would
        // leave it at its first generation's place. id breaks ties for the keyset cursor.
        Sort sort = Sort.by(Sort.Direction.DESC, "updatedAt")
                .and(Sort.by(Sort.Direction.DESC, "id"));
        Window<PdfJobEntity> jobWindow = pdfJobRepository.findByStatusAndHealingCaseIdIn(
                JobStatus.COMPLETED,
                healingCaseIds,
                scrollPosition != null ? scrollPosition : ScrollPosition.keyset(),
                Limit.of(limitSize),
                sort
        );
        // The review state rides along so the list shows each Submit button with the rows, not after
        // a second request. Left out entirely while case review is off for this healer.
        Map<UUID, CaseReviewStatusResponse> reviews = Map.of();
        if (featureFlags.caseReviewEnabled() && !jobWindow.isEmpty()) {
            reviews = reviewSubmissionService.statusesFor(
                    jobWindow.getContent().stream().map(PdfJobEntity::getHealingCaseId).distinct().toList());
        }
        Map<UUID, CaseReviewStatusResponse> reviewByCase = reviews;
        return jobWindow.map(job ->
                new PdfJobDTO(job.getHealingCaseId(), job.getFileUrl(), job.getUpdatedAt(),
                        reviewByCase.get(job.getHealingCaseId())));
    }

    @Auditable(action = "DOWNLOAD_PDF_FILE")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public byte[] downloadFile(String fileUrl) {
        requireFileAccess(fileUrl);
        try {
            return storageObjectReader.read(fileUrl);
        } catch (StorageReadException e) {
            switch (e.reason()) {
                case NOT_OK:
                    throw new ResourceNotFoundException("File", fileUrl);
                case INTERRUPTED:
                    throw new IllegalStateException("Interrupted while reading the file from storage", e.getCause());
                default:
                    throw new IllegalStateException("Could not read the file from storage", e.getCause());
            }
        }
    }

    @Auditable(action = "DOWNLOAD_PDF")
    @Transactional
    public PreSignedUrlResponse getPreSignedDownloadUrl(String fileUrl) {
        requireFileAccess(fileUrl);
        return new PreSignedUrlResponse(
                storageService.generatePresignedDownloadUrl(fileUrl).toString(),
                Instant.now().plus(Duration.ofMinutes(10))
        );
    }

    /**
     * D-18 (T-23-04-CG): the credit-gate HTTP call (checkAndDeduct) must run
     * with NO active DB transaction — a slow/hung creditService must not pin
     * a Hikari connection. Propagation.NOT_SUPPORTED overrides the class-level
     * @Transactional so this entry method itself opens no transaction; the
     * existence check and the DB work below each run in their OWN short
     * transaction, invoked through the self-proxy (see `self` field javadoc).
     * Ordering (validate → deduct → DB work), the unconditional deduct, the
     * existing-job branch, and the afterCommit publish are all unchanged.
     */
    @Auditable(action = "SEND_MESSAGE")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public JobAckResponse postMessageToGeneratePdf(UUID healingCaseId) {
        self.getObject().validateCaseExists(healingCaseId);
        HealingCase healingCase = findOrThrow(healingCaseId);
        // transport rest: refuse before anything is charged or saved when the healer is over the
        // per-minute limit (429) or pdfWorker's circuit breaker is open (503).
        com.pranicdoc.cph.healing.pdfjob.PdfJobRateLimiter rateLimiter =
                pdfJobRateLimiter == null ? null : pdfJobRateLimiter.getIfAvailable();
        com.pranicdoc.cph.healing.pdfjob.PdfJobDispatcher dispatcher =
                pdfJobDispatcher == null ? null : pdfJobDispatcher.getIfAvailable();
        if (rateLimiter != null) {
            rateLimiter.check(healingCase.getHealerId());
        }
        if (dispatcher != null) {
            dispatcher.requireAvailable();
        }
        // A case paid for when it was unlocked gets its PDFs free. Cases from before unlocking
        // existed still pay once, on their first PDF.
        if (healingCase.getCreditChargedAt() == null) {
            creditGateService.checkAndDeduct(securityContextUtil.getCurrentHealerId(),
                    healingCase.getHealerId(), healingCaseId);
        }
        JobAckResponse ack = self.getObject().buildAndEnqueuePdfJob(healingCaseId);
        // transport rest: the job is committed as DRAFT; send it now, outside any transaction. Retries
        // happen inside; when they run out (or pdfWorker refuses the job) the job is marked FAILED and
        // this throws a 503, so the user sees the error and can ask again.
        if (dispatcher != null && ack != null) {
            dispatcher.dispatch(ack.jobId());
        }
        return ack;
    }

    /**
     * D-18 step 1: brief existence check in its own read-only transaction —
     * opens and closes a Hikari connection before the credit-gate HTTP call
     * below, preserving the pre-refactor "case not found" -> throw-before-
     * deduct behavior.
     */
    @Transactional(readOnly = true)
    public void validateCaseExists(UUID healingCaseId) {
        if (!caseRepository.existsById(healingCaseId)) {
            throw new ResourceNotFoundException("HealingCase", healingCaseId);
        }
    }

    /**
     * D-18 step 2 / D-25 /INFRA-01: snapshot build + existing-job branch +
     * save + afterCommit publish, all inside one transaction — runs AFTER the
     * credit-gate HTTP call returns, so no connection is held during that
     * round-trip. Uses the bounded @EntityGraph load (findWithSessionsById)
     * instead of the plain findOrThrow + full lazy traversal that caused the
     * PDF-path N+1.
     */
    @Transactional
    public JobAckResponse buildAndEnqueuePdfJob(UUID healingCaseId) {
        caseRepository.lockRow(healingCaseId);
        HealingCase healingCase = caseRepository.findWithSessionsById(healingCaseId)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", healingCaseId));
        Patient patientEntity = patientRepository.findById(healingCase.getPatientId())
                .orElseThrow(() -> new ResourceNotFoundException("No Patient found"));

        // A PDF the user asks for prints the catalog as it is now, closed cases included.
        protocolResolver.refreshForPdf(healingCase);
        com.pranicdoc.common.dto.CaseSnapshot caseSnapshot = cphCaseMapper.toCaseSnapshot(healingCase);
        com.pranicdoc.common.dto.Patient patientSnapshot = cphCaseMapper.toPatientSnapshot(patientEntity);

        String healingCaseData;
        try {
            ObjectNode root = objectMapper.valueToTree(caseSnapshot);
            root.set("patient", objectMapper.valueToTree(patientSnapshot));
            // Cases created before consent existed have no declaration: no signature then.
            Declaration declaration = healingCase.getDeclaration();
            root.put("healerSign", declaration != null
                    ? currentHealerName(healingCase.getHealerId(), declaration.getHealerSignature())
                    : null);
            CaseClosure closure = healingCase.getClosure();
            if (closure != null && root.get("caseClosure") instanceof ObjectNode closureNode) {
                closureNode.put("healerSignature",
                        currentHealerName(closure.getClosedBy(), closure.getHealerSignature()));
            }
            healingCaseData = objectMapper.writeValueAsString(root);
        } catch (Exception e) {
            throw new RuntimeException("Failed to serialize healing case snapshot", e);
        }
        Optional<PdfJobEntity> existingJobOpt =
                pdfJobRepository.findTopByHealingCaseIdOrderByCreatedAtDesc(healingCaseId);
        if (existingJobOpt.isPresent()) {
            PdfJobEntity existingJob = existingJobOpt.get();
            JobStatus currentStatus = existingJob.getStatus();
            if (JobStatus.STARTED.equals(currentStatus) || JobStatus.PROCESSING.equals(currentStatus)) {
                throw new com.pranicdoc.cph.common.exception.PdfAlreadyInProgressException();
            }
            if (JobStatus.COMPLETED.equals(currentStatus)) {
                // Always regenerate, even when the case data is unchanged: the PDF also depends on
                // the template and pdfWorker's rendering, which can change between generations.
                existingJob.setHealingCaseData(healingCaseData);
                existingJob.setStatus(JobStatus.DRAFT);
                existingJob.setCorrelationId(com.pranicdoc.cph.common.tracing.RequestContext.correlationId());
                pdfJobRepository.save(existingJob);
                String existingJobId = existingJob.getJobId();
                log.info("PDF job requeued jobId={} caseId={}", existingJobId, healingCaseId);
                publishJobMessage(existingJobId, healingCaseId);
                return new JobAckResponse(existingJobId, JobStatus.PROCESSING);
            }
        }
        // D-26-03: healer-derived prefix ('H' + first 8 hex of healerId, uppercased,
        // hyphens stripped); uniqueness comes from the trailing UUID, not the prefix.
        // FLAG(Phase 28/pdfWorker): confirm jobId is treated as opaque or update pdfWorker's parser.
        String jobId = "H" + securityContextUtil.getCurrentHealerId().toString()
                .replace("-", "").substring(0, 8).toUpperCase() + "-" + UUID.randomUUID();
        PdfJobEntity entity = PdfJobEntity.create(jobId, healingCaseId, healingCaseData);
        pdfJobRepository.save(entity);
        log.info("PDF job created jobId={} caseId={}", jobId, healingCaseId);
        publishJobMessage(jobId, healingCaseId);
        return new JobAckResponse(jobId, JobStatus.PROCESSING);
    }

    /**
     * The name to print on a (re)generated PDF, so a renamed healer reads the same on every page.
     * Read from the table, not the healerName cache. The stored signature is left as recorded and
     * is what gets printed when the healer can't be resolved.
     */
    private String currentHealerName(UUID healerId, String storedName) {
        String name = healerId == null ? null : healerRepository.findFullNameById(healerId);
        return name == null || name.isBlank() ? storedName : name;
    }

    private void publishJobMessage(String jobId, UUID healingCaseId) {
        transactionService.runAfterCommit(() -> messageService.publish(jobId, healingCaseId));
    }

    @Transactional(readOnly = true)
    public List<DashboardTopSymptom> getTopSymptoms(UUID healerId, LocalDate from, LocalDate to) {
        return caseRepository.getTopSymptoms(healerId, from, to, PageRequest.of(0, 10));
    }

    @Transactional(readOnly = true)
    public List<DashboardTopProtocol> getTopProtocols(UUID healerId, LocalDate from, LocalDate to) {
        Instant fromInstant = from.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant toInstant = to.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        return healingDetailsRepository.getTopProtocols(healerId, fromInstant, toInstant, PageRequest.of(0, 10));
    }

    @Transactional(readOnly = true)
    public List<DashboardUpcomingSession> getActiveCasesForQueue(UUID healerId) {
        return caseRepository.getActiveCasesForQueue(healerId).stream()
                .map(p -> new DashboardUpcomingSession(
                        p.getId(),
                        p.getPatientFirstName(),
                        p.getPatientLastName(),
                        p.getLastSessionDate(),
                        null,
                        "ACTIVE_CASE"
                ))
                .toList();
    }

    /** Cases in these statuses for the dashboard list, newest activity first; {@code q} matches the patient name. */
    @Transactional(readOnly = true)
    public PageResponse<DashboardCase> getDashboardCases(UUID healerId, Collection<CaseStatus> statuses, String q, Pageable pageable) {
        List<String> names = statuses.stream().map(Enum::name).toList();
        String needle = likeNeedle(q);
        return PageResponse.from(caseRepository.getDashboardCases(healerId, names, needle, pageable)
                .map(p -> new DashboardCase(
                        p.getCaseId(),
                        p.getPatientFirstName(),
                        p.getPatientLastName(),
                        p.getStatus(),
                        p.getLastSessionDate()
                )));
    }

    /** Closed cases still without a generated PDF, for the dashboard list; {@code q} matches the patient name. */
    @Transactional(readOnly = true)
    public PageResponse<DashboardPendingReport> getPendingReportsPage(UUID healerId, String q, Pageable pageable) {
        return PageResponse.from(caseRepository.getPendingReportsPage(healerId, likeNeedle(q), pageable)
                .map(p -> new DashboardPendingReport(
                        p.getCaseId(),
                        p.getPatientFirstName(),
                        p.getPatientLastName(),
                        p.getClosureDate()
                )));
    }

    /** The search text with LIKE wildcards escaped, so a typed % or _ matches itself. */
    private static String likeNeedle(String q) {
        return q == null ? "" : q.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    @Transactional(readOnly = true)
    public List<DashboardPendingReport> getPendingReports(UUID healerId) {
        return caseRepository.getPendingReportsForQueue(healerId).stream()
                .map(p -> new DashboardPendingReport(
                        p.getCaseId(),
                        p.getPatientFirstName(),
                        p.getPatientLastName(),
                        p.getClosureDate()
                ))
                .toList();
    }

    @Auditable(action = "RESEND_FEEDBACK")
    @Transactional
    public void resendFeedback(UUID caseId, boolean isFinal) {
        HealingCase healingCase = findOrThrow(caseId);
        if (!healingCase.getHealerId().equals(securityContextUtil.getCurrentHealerId())) {
            throw new org.springframework.security.access.AccessDeniedException("Not authorized");
        }
        feedbackLinkRepository.markUsedBySessionId(caseId, LinkStatus.USED, LinkStatus.ACTIVE);
        HealingSession latestSession = healingCase.getSessions().stream()
                .filter(s -> s.getSessionDate() != null)
                .max(java.util.Comparator.comparing(HealingSession::getSessionDate))
                .orElseThrow(() -> new ResourceNotFoundException("HealingSession", caseId));
        notificationService.sendFeedbackNotification(latestSession, isFinal);
    }
}