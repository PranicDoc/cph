package com.pranicdoc.cph.patient.service;

import com.pranicdoc.cph.common.audit.AuditLogRepository;
import com.pranicdoc.cph.common.encryption.EncryptedStringConverter;
import com.pranicdoc.cph.common.util.TransactionService;
import com.pranicdoc.cph.healing.model.CaseImport;
import com.pranicdoc.cph.healing.repository.CaseClosureRepository;
import com.pranicdoc.cph.healing.repository.CaseImportRepository;
import com.pranicdoc.cph.healing.repository.CaseMedicalSnapshotRepository;
import com.pranicdoc.cph.healing.repository.CaseChiefComplaintRepository;
import com.pranicdoc.cph.healing.repository.CaseMedicationRepository;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.CaseSymptomRepository;
import com.pranicdoc.cph.healing.repository.ChakraReadingRepository;
import com.pranicdoc.cph.healing.repository.ChakraScanRepository;
import com.pranicdoc.cph.healing.repository.DeclarationRepository;
import com.pranicdoc.cph.healing.repository.HealerProtocolUnderstandingRepository;
import com.pranicdoc.cph.healing.repository.HealingDetailsRepository;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.healing.repository.ProtocolColorRepository;
import com.pranicdoc.cph.healing.repository.ProtocolEntryRepository;
import com.pranicdoc.cph.healing.repository.QualitativeFeedbackRepository;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.healing.repository.SymptomFeedbackRepository;
import com.pranicdoc.cph.healing.repository.TreatmentStepRepository;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.notification.repository.OutboxRepository;
import com.pranicdoc.cph.patient.repository.PatientMedicalHistoryRepository;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.review.repository.ReviewCommentRepository;
import com.pranicdoc.cph.review.repository.ReviewRevisionRepository;
import com.pranicdoc.cph.review.repository.ReviewSubmissionRepository;
import com.pranicdoc.storage.service.StorageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.regex.Pattern;

/**
 * Erases a patient's records for good: the patient, medical history, every case with its sessions,
 * scans, protocol, feedback, closure, PDF job and case-review rows (submissions, revisions, comments),
 * the audit-history copies of those rows, the action log's entries about them and the messages sent for them.
 *
 * <p>The tables are listed here (child to parent) rather than discovered, so a new table that holds
 * patient data is never erased by accident; add it here and to {@link EraseCoverage} when one is created
 * ({@code EraseCoverageGuardTest} fails the build until you do). The patient's signed declaration is kept on
 * purpose, as proof of consent.
 *
 * <p>The PDFs those rows point at in object storage (the job PDFs, the review copies and the uploaded lab files) are deleted
 * once the surrounding transaction has committed, on a background executor so the erase never waits for
 * storage, best effort: a storage failure (or a rejected task) is logged and never affects the erase, and
 * nothing is deleted if the erase rolls back.
 */
@Component
@Slf4j
public class RecordPurger {

    /**
     * Every table this class deletes from (the {@code _aud} copies follow their table). {@link EraseCoverage}
     * is derived from it, and the full-plan integration test seeds a row in each and checks it is gone.
     */
    public static final List<String> PURGED_TABLES = List.of(
            "patient", "patient_medical_history", "healing_case", "case_closure", "case_medical_snapshot",
            "case_medication", "case_chief_complaint", "case_symptom", "feedback_link", "healer_protocol_understanding",
            "healing_details", "treatment_step", "treatment_step_targets", "healing_session", "chakra_scan",
            "chakra_reading", "protocol_entry", "protocol_color", "qualitative_feedback", "symptom_feedback",
            "pdf_job", "review_submission", "review_revision", "review_comment", "audit_log", "notification_outbox");

    private static final Pattern LAB_FILE = Pattern.compile("lab-findings/[^\"]+");

    private final PatientRepository patients;
    private final PatientMedicalHistoryRepository medicalHistories;
    private final CaseRepository cases;
    private final CaseClosureRepository closures;
    private final CaseMedicalSnapshotRepository snapshots;
    private final CaseMedicationRepository medications;
    private final CaseChiefComplaintRepository chiefComplaints;
    private final CaseSymptomRepository caseSymptoms;
    private final DeclarationRepository declarations;
    private final FeedbackLinkRepository feedbackLinks;
    private final HealerProtocolUnderstandingRepository understandings;
    private final HealingDetailsRepository healingDetails;
    private final TreatmentStepRepository treatmentSteps;
    private final SessionRepository sessions;
    private final ChakraScanRepository scans;
    private final ChakraReadingRepository readings;
    private final ProtocolEntryRepository protocolEntries;
    private final ProtocolColorRepository protocolColors;
    private final QualitativeFeedbackRepository qualitativeFeedback;
    private final SymptomFeedbackRepository symptomFeedback;
    private final PdfJobRepository pdfJobs;
    private final ReviewSubmissionRepository submissions;
    private final ReviewRevisionRepository revisions;
    private final ReviewCommentRepository comments;
    private final CaseImportRepository caseImports;
    private final OutboxRepository messages;
    private final AuditLogRepository auditLog;
    private final EncryptedStringConverter encryption;
    private final StorageService storage;
    private final Executor executor;
    private final TransactionService transactions;

    // One argument per repository so the erase plan below reads as a plain list of what it touches.
    @SuppressWarnings("java:S107")
    public RecordPurger(PatientRepository patients, PatientMedicalHistoryRepository medicalHistories,
                        CaseRepository cases, CaseClosureRepository closures,
                        CaseMedicalSnapshotRepository snapshots, CaseMedicationRepository medications,
                        CaseChiefComplaintRepository chiefComplaints, CaseSymptomRepository caseSymptoms, DeclarationRepository declarations,
                        FeedbackLinkRepository feedbackLinks, HealerProtocolUnderstandingRepository understandings,
                        HealingDetailsRepository healingDetails, TreatmentStepRepository treatmentSteps,
                        SessionRepository sessions, ChakraScanRepository scans, ChakraReadingRepository readings,
                        ProtocolEntryRepository protocolEntries, ProtocolColorRepository protocolColors,
                        QualitativeFeedbackRepository qualitativeFeedback, SymptomFeedbackRepository symptomFeedback,
                        PdfJobRepository pdfJobs, ReviewSubmissionRepository submissions,
                        ReviewRevisionRepository revisions, ReviewCommentRepository comments,
                        CaseImportRepository caseImports, OutboxRepository messages,
                        AuditLogRepository auditLog, EncryptedStringConverter encryption,
                        StorageService storage, @Qualifier("fileCleanupExecutor") Executor executor,
                        TransactionService transactions) {
        this.patients = patients;
        this.medicalHistories = medicalHistories;
        this.cases = cases;
        this.closures = closures;
        this.snapshots = snapshots;
        this.medications = medications;
        this.chiefComplaints = chiefComplaints;
        this.caseSymptoms = caseSymptoms;
        this.declarations = declarations;
        this.feedbackLinks = feedbackLinks;
        this.understandings = understandings;
        this.healingDetails = healingDetails;
        this.treatmentSteps = treatmentSteps;
        this.sessions = sessions;
        this.scans = scans;
        this.readings = readings;
        this.protocolEntries = protocolEntries;
        this.protocolColors = protocolColors;
        this.qualitativeFeedback = qualitativeFeedback;
        this.symptomFeedback = symptomFeedback;
        this.pdfJobs = pdfJobs;
        this.submissions = submissions;
        this.revisions = revisions;
        this.comments = comments;
        this.caseImports = caseImports;
        this.messages = messages;
        this.auditLog = auditLog;
        this.encryption = encryption;
        this.storage = storage;
        this.executor = executor;
        this.transactions = transactions;
    }

    /** Erases one patient and everything of theirs but the signed consent. Runs in the caller's transaction, or its own. */
    @Transactional
    public void purgePatient(UUID patientId) {
        List<UUID> caseIds = cases.findIdsByPatientId(patientId);
        List<UUID> submissionIds = caseIds.isEmpty() ? List.of() : submissions.findIdsByCaseIds(caseIds);
        List<String> files = new ArrayList<>();
        if (!caseIds.isEmpty()) {
            files.addAll(pdfJobs.findFileUrlsByCaseIds(caseIds));
            files.addAll(labFilesOf(caseIds));
        }
        files.addAll(reviewFilesOf(submissionIds));

        List<UUID> patient = List.of(patientId);
        auditLog.eraseByEntityIds(patient);
        if (!files.isEmpty()) {
            auditLog.eraseByPayloads(files.stream().map(file -> '"' + file + '"').toList());
        }
        medicalHistories.eraseAuditByPatientIds(patient);
        medicalHistories.eraseByPatientIds(patient);
        purgeCases(caseIds, submissionIds);
        patients.eraseAuditByIds(patient);
        patients.eraseByIds(patient);
        deleteStoredFilesAfterCommit(files);
    }

    /**
     * Erases every review submission the healer opened, with its revisions, comments and review copies.
     * Their patients' purge already removes these; this catches any that point at the healer through
     * another case. Runs in the caller's transaction, or its own.
     */
    @Transactional
    public void purgeReviewSubmissionsOfHealer(UUID healerId) {
        List<UUID> submissionIds = submissions.findIdsByHealerId(healerId);
        List<String> files = reviewFilesOf(submissionIds);
        purgeSubmissions(submissionIds);
        deleteStoredFilesAfterCommit(files);
    }

    /** Erases every old-case import of the healer, finished or not, with the uploaded PDFs and page pictures. */
    @Transactional
    public void purgeImportsOfHealer(UUID healerId) {
        List<CaseImport> imports = caseImports.findByHealerId(healerId);
        caseImports.deleteAll(imports);
        deleteStoredFilesAfterCommit(imports.stream().flatMap(row -> row.storedKeys().stream()).toList());
    }

    /** The signed consents {@link #purgePatient} keeps: only for the end-to-end tests' patients, before that call. */
    @Transactional
    public void eraseConsents(UUID patientId) {
        List<UUID> caseIds = cases.findIdsByPatientId(patientId);
        if (!caseIds.isEmpty()) {
            declarations.eraseAuditByCaseIds(caseIds);
            declarations.eraseByCaseIds(caseIds);
        }
    }

    /** Case ids of a patient (also the soft-deleted ones), for callers that need to clean up files. */
    public List<UUID> caseIdsOf(UUID patientId) {
        return cases.findIdsByPatientId(patientId);
    }

    /** The cases, child tables first. The order matters for the foreign keys. */
    private void purgeCases(List<UUID> caseIds, List<UUID> submissionIds) {
        if (caseIds.isEmpty()) {
            return;
        }
        closures.eraseAuditByCaseIds(caseIds);
        closures.eraseByCaseIds(caseIds);
        snapshots.eraseAuditByCaseIds(caseIds);
        snapshots.eraseByCaseIds(caseIds);
        medications.eraseAuditByCaseIds(caseIds);
        medications.eraseByCaseIds(caseIds);
        chiefComplaints.eraseAuditByCaseIds(caseIds);
        chiefComplaints.eraseByCaseIds(caseIds);
        List<UUID> symptomIds = caseSymptoms.findIdsByCaseIds(caseIds);
        if (!symptomIds.isEmpty()) {
            symptomFeedback.eraseAuditByCaseSymptomIds(symptomIds);
            symptomFeedback.eraseByCaseSymptomIds(symptomIds);
            caseSymptoms.eraseAuditByIds(symptomIds);
            caseSymptoms.eraseByIds(symptomIds);
        }
        caseIds.forEach(caseId -> messages.eraseByCaseId(caseId.toString()));
        feedbackLinks.eraseByCaseIds(caseIds);
        understandings.eraseAuditByCaseIds(caseIds);
        understandings.eraseByCaseIds(caseIds);
        purgeHealingDetails(healingDetails.findIdsByCaseIds(caseIds));
        purgeSessions(sessions.findIdsByCaseIds(caseIds));
        auditLog.eraseByEntityIds(caseIds);
        pdfJobs.eraseAuditByCaseIds(caseIds);
        pdfJobs.eraseByCaseIds(caseIds);
        purgeSubmissions(submissionIds);
        cases.eraseAuditByIds(caseIds);
        cases.eraseByIds(caseIds);
    }

    private void purgeHealingDetails(List<UUID> detailsIds) {
        if (detailsIds.isEmpty()) {
            return;
        }
        List<UUID> stepIds = treatmentSteps.findIdsByHealingDetailsIds(detailsIds);
        if (!stepIds.isEmpty()) {
            // The step's target list is a plain value table: no id of its own, no history copy.
            treatmentSteps.eraseTargetsByStepIds(stepIds);
            treatmentSteps.eraseAuditByIds(stepIds);
            treatmentSteps.eraseByIds(stepIds);
        }
        healingDetails.eraseAuditByIds(detailsIds);
        healingDetails.eraseByIds(detailsIds);
    }

    private void purgeSessions(List<UUID> sessionIds) {
        if (sessionIds.isEmpty()) {
            return;
        }
        List<UUID> scanIds = scans.findIdsBySessionIds(sessionIds);
        if (!scanIds.isEmpty()) {
            readings.eraseAuditByScanIds(scanIds);
            readings.eraseByScanIds(scanIds);
            scans.eraseAuditByIds(scanIds);
            scans.eraseByIds(scanIds);
        }
        List<UUID> entryIds = protocolEntries.findIdsBySessionIds(sessionIds);
        if (!entryIds.isEmpty()) {
            protocolColors.eraseAuditByEntryIds(entryIds);
            protocolColors.eraseByEntryIds(entryIds);
            protocolEntries.eraseAuditByIds(entryIds);
            protocolEntries.eraseByIds(entryIds);
        }
        qualitativeFeedback.eraseAuditBySessionIds(sessionIds);
        qualitativeFeedback.eraseBySessionIds(sessionIds);
        symptomFeedback.eraseAuditBySessionIds(sessionIds);
        symptomFeedback.eraseBySessionIds(sessionIds);
        auditLog.eraseByEntityIds(sessionIds);
        sessions.eraseAuditByIds(sessionIds);
        sessions.eraseByIds(sessionIds);
    }

    /** Review threads: comments (a reply is unlinked from its parent first), then revisions, then the submissions. */
    private void purgeSubmissions(List<UUID> submissionIds) {
        if (submissionIds.isEmpty()) {
            return;
        }
        comments.unlinkParentsBySubmissionIds(submissionIds);
        comments.eraseAuditBySubmissionIds(submissionIds);
        comments.eraseBySubmissionIds(submissionIds);
        List<UUID> revisionIds = revisions.findIdsBySubmissionIds(submissionIds);
        if (!revisionIds.isEmpty()) {
            comments.unlinkParentsByRevisionIds(revisionIds);
            comments.eraseAuditByRevisionIds(revisionIds);
            comments.eraseByRevisionIds(revisionIds);
            revisions.eraseAuditByIds(revisionIds);
            revisions.eraseByIds(revisionIds);
        }
        auditLog.eraseByEntityIds(submissionIds);
        submissions.eraseAuditByIds(submissionIds);
        submissions.eraseByIds(submissionIds);
    }

    private List<String> labFilesOf(List<UUID> caseIds) {
        List<String> files = new ArrayList<>();
        for (String stored : cases.findStoredLabFindingsByIds(caseIds)) {
            try {
                LAB_FILE.matcher(encryption.convertToEntityAttribute(stored)).results().forEach(m -> files.add(m.group()));
            } catch (RuntimeException e) {
                log.warn("Could not read the lab file list of cases {}; remove their files by hand", caseIds);
            }
        }
        return files;
    }

    private List<String> reviewFilesOf(List<UUID> submissionIds) {
        List<String> files = new ArrayList<>();
        if (!submissionIds.isEmpty()) {
            files.addAll(revisions.findFileUrlsBySubmissionIds(submissionIds));
            files.addAll(revisions.findReviewFileUrlsBySubmissionIds(submissionIds));
        }
        return files;
    }

    /**
     * After the surrounding transaction commits (at once when there is none), on the background executor,
     * best effort: a failed key or a rejected task is logged and never thrown, the erase is already done.
     */
    private void deleteStoredFilesAfterCommit(List<String> keys) {
        List<String> unique = List.copyOf(new LinkedHashSet<>(keys));
        if (unique.isEmpty()) {
            return;
        }
        transactions.runAfterCommitOrNow(() -> submitDeletion(unique));
    }

    private void submitDeletion(List<String> keys) {
        try {
            executor.execute(() -> deleteAll(keys));
        } catch (Exception e) {
            log.warn("Could not queue the deletion of {} stored file(s) after an erase; remove them by hand: {}",
                    keys.size(), e.toString());
        }
    }

    private void deleteAll(List<String> keys) {
        for (String key : keys) {
            try {
                storage.delete(key);
            } catch (Exception e) {
                log.warn("Could not delete stored file {} after an erase; remove it by hand: {}", key, e.toString());
            }
        }
    }
}
