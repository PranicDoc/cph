package com.pranicdoc.cph.healing.caseimport;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.enums.CaseImportStatus;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.exception.ServiceUnavailableException;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tracing.RequestContext;
import com.pranicdoc.cph.common.util.TransactionService;
import com.pranicdoc.cph.healing.caseimport.ReadValue.Sure;
import com.pranicdoc.cph.healing.model.CaseImport;
import com.pranicdoc.cph.healing.model.CaseMedicalSnapshot;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.healing.pdfjob.NonRetryableDispatchException;
import com.pranicdoc.cph.healing.pdfjob.PdfWorkerClient;
import com.pranicdoc.cph.healing.repository.CaseImportRepository;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.service.impl.ProtocolSelectionResolver;
import com.pranicdoc.cph.masterdata.repository.ChakraCatalogRepository;
import com.pranicdoc.cph.patient.dto.MedicalHistoryRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.model.PatientMedicalHistory;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.storage.service.StorageService;
import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Imports an old case from a PDF of the healing data sheet. The PDF is stored and handed to pdfWorker, which
 * answers with the values it read; the healer checks them, and {@link #confirm} makes the patient, the case and
 * its sessions in one transaction.
 *
 * <p>The records are built here and not through the session and closing services on purpose: those message the
 * patient, and an old case must not.
 */
@Service
@Slf4j
public class CaseImportService {

    /** Why a sheet could not be read, as pdfWorker reports it; the screen has a sentence for each. */
    static final Set<String> REASONS = Set.of("UNKNOWN_LAYOUT", "LOCKED", "SCANNED", "SEVERAL_SHEETS",
            "UNREADABLE");
    /** pdfWorker could not be reached, or never answered. */
    static final String NO_ANSWER = "NO_ANSWER";

    private static final List<CaseImportStatus> LISTED = List.of(CaseImportStatus.QUEUED, CaseImportStatus.READING,
            CaseImportStatus.READY, CaseImportStatus.FAILED);
    private static final Pattern FIELD = Pattern.compile("^[a-z]+(\\.[A-Za-z0-9]{1,30}){1,4}$");
    private static final int MAX_VALUE = 5000;
    private static final int MAX_VALUES = 5000;
    private static final int MAX_PAGES = 60;
    /** Unfinished imports one healer may have, so nobody fills the storage by accident. */
    private static final int MAX_OPEN = 50;

    private final CaseImportRepository imports;
    private final PatientRepository patients;
    private final CaseRepository cases;
    private final ChakraCatalogRepository chakras;
    private final ProtocolSelectionResolver protocolResolver;
    private final HealerCacheService healers;
    private final SecurityContextUtil security;
    private final FeatureFlags flags;
    private final StorageService storage;
    private final ObjectProvider<PdfWorkerClient> pdfWorker;
    private final ObjectMapper objectMapper;
    private final EntityManager entityManager;
    private final TransactionTemplate tx;
    private final TransactionService transactions;
    private final Executor fileCleanup;

    @SuppressWarnings("java:S107")
    public CaseImportService(CaseImportRepository imports, PatientRepository patients, CaseRepository cases,
            ChakraCatalogRepository chakras, ProtocolSelectionResolver protocolResolver, HealerCacheService healers,
            SecurityContextUtil security, FeatureFlags flags, StorageService storage,
            ObjectProvider<PdfWorkerClient> pdfWorker, ObjectMapper objectMapper, EntityManager entityManager,
            PlatformTransactionManager txManager, TransactionService transactions,
            @Qualifier("fileCleanupExecutor") Executor fileCleanup) {
        this.imports = imports;
        this.patients = patients;
        this.cases = cases;
        this.chakras = chakras;
        this.protocolResolver = protocolResolver;
        this.healers = healers;
        this.security = security;
        this.flags = flags;
        this.storage = storage;
        this.pdfWorker = pdfWorker;
        this.objectMapper = objectMapper;
        this.entityManager = entityManager;
        this.tx = new TransactionTemplate(txManager);
        this.transactions = transactions;
        this.fileCleanup = fileCleanup;
    }

    // --- The healer's side ---

    /** Stores the PDF and sends it to be read. When pdfWorker is busy the import waits and the sweep sends it. */
    @Auditable(action = "IMPORT_CASE_UPLOAD", auditPayload = false)
    public CaseImportViews.Summary submit(MultipartFile file, boolean patientAgreed) {
        UUID healerId = requireEnabled();
        if (!patientAgreed) {
            throw new IllegalArgumentException("Please confirm that the patient agreed to you keeping their record");
        }
        if (pdfWorker.getIfAvailable() == null) {
            throw new ServiceUnavailableException("Importing old cases isn't available right now");
        }
        byte[] pdf = read(file);
        if (!isPdf(pdf)) {
            throw new IllegalArgumentException("Only a PDF can be imported");
        }
        if (imports.findByHealerIdAndStatusInOrderByCreatedAtDesc(healerId, LISTED).size() >= MAX_OPEN) {
            throw new IllegalArgumentException("Finish or remove some of your imports before adding another");
        }
        CaseImport row = CaseImport.create(healerId, fileName(file));
        storage.upload(row.sourceKey(), pdf, "application/pdf");
        try {
            tx.executeWithoutResult(status -> entityManager.persist(row));
        } catch (RuntimeException e) {
            deleteFiles(List.of(row.sourceKey()));
            throw e;
        }
        dispatch(row.getId(), Integer.MAX_VALUE);
        return summary(imports.findById(row.getId()).orElse(row));
    }

    public List<CaseImportViews.Summary> list() {
        UUID healerId = requireEnabled();
        return imports.findByHealerIdAndStatusInOrderByCreatedAtDesc(healerId, LISTED).stream()
                .map(this::summary).toList();
    }

    public CaseImportViews.Detail get(UUID id) {
        CaseImport row = own(id);
        List<ReadValue> values = values(row);
        List<String> pages = row.getStatus() != CaseImportStatus.READY ? List.of()
                : IntStream.rangeClosed(1, row.getPageCount())
                        .mapToObj(page -> storage.generatePresignedDownloadUrl(row.pageKey(page)).toString()).toList();
        List<CaseImportViews.SamePhone> samePhone = samePhone(row.getHealerId(), sheet(values).contact()).stream()
                .map(p -> new CaseImportViews.SamePhone(p.getId(), fullName(p), p.getPatientCode())).toList();
        return new CaseImportViews.Detail(row.getId(), row.getFileName(), row.getStatus(), row.getFailureReason(),
                row.getHealingCaseId(), pages, values, samePhone);
    }

    /** Keeps what the healer corrected or confirmed; every field sent counts as checked. */
    @Auditable(action = "IMPORT_CASE_CORRECT", auditPayload = false)
    public CaseImportViews.Detail correct(UUID id, Map<String, String> corrections) {
        own(id);
        corrections.forEach((field, value) -> {
            if (!FIELD.matcher(field).matches() || (value != null && value.length() > MAX_VALUE)) {
                throw new IllegalArgumentException("A corrected value isn't valid");
            }
        });
        tx.executeWithoutResult(status -> {
            CaseImport row = lockReady(id);
            Map<String, ReadValue> byField = new LinkedHashMap<>();
            values(row).forEach(v -> byField.put(v.field(), v));
            corrections.forEach((field, value) -> byField.compute(field, (key, old) -> old == null
                    ? new ReadValue(field, value, Sure.CHECKED, null) : old.checkedAs(value)));
            if (byField.size() > MAX_VALUES) {
                throw new IllegalArgumentException("There are too many values in this import");
            }
            row.setResultJson(json(new ArrayList<>(byField.values())));
        });
        return get(id);
    }

    /**
     * Makes the patient, the case and its sessions, all or nothing, and drops the uploaded files. The row is
     * locked first, so a double tap makes one case and the second one gets the same answer.
     */
    @Auditable(action = "IMPORT_CASE_SAVE", auditPayload = false)
    public CaseImportViews.Saved confirm(UUID id, CaseImportViews.Confirmation choice) {
        own(id);
        return tx.execute(status -> save(id, choice));
    }

    private CaseImportViews.Saved save(UUID id, CaseImportViews.Confirmation choice) {
        CaseImport row = imports.lockById(id).orElseThrow(() -> new ResourceNotFoundException("Import", id));
        if (row.getStatus() == CaseImportStatus.SAVED && row.getHealingCaseId() != null) {
            HealingCase made = cases.findById(row.getHealingCaseId())
                    .orElseThrow(() -> new ResourceNotFoundException("Import", id));
            return new CaseImportViews.Saved(made.getPatientId(), made.getId());
        }
        requireReady(row);
        List<ReadValue> values = values(row);
        long unchecked = values.stream().filter(v -> v.sure() == Sure.UNSURE).count();
        if (unchecked > 0) {
            throw new IllegalArgumentException(unchecked == 1 ? "1 value still needs your check"
                    : unchecked + " values still need your check");
        }
        ImportedSheet sheet = sheet(values);
        UUID healerId = row.getHealerId();
        String healerName = healers.getName(healerId);
        Patient patient = patientFor(sheet, healerId, choice);

        HealingCase healingCase = HealingCase.create(patient.getId(), healerId,
                sheet.declaration(fullName(patient), healerName));
        if (patient.getMedicalHistory() != null) {
            CaseMedicalSnapshot.upsert(healingCase, patient.getMedicalHistory());
        }
        List<SelectedProtocol> protocols = protocolResolver.resolve(healerId, sheet.pickedProtocols(), List.of());
        protocolResolver.applyPageBoxes(healingCase, protocols);
        sheet.fill(healingCase, protocols, chakras.findByHealerIdIsNullOrHealerId(healerId), healerName);
        entityManager.persist(healingCase);

        row.setHealingCaseId(healingCase.getId());
        row.setStatus(CaseImportStatus.SAVED);
        row.clearDetails();
        List<String> files = row.storedKeys();
        // Last: it flushes everything above and detaches it.
        cases.backdate(healingCase.getId(), happenedOn(healingCase));
        transactions.runAfterCommitOrNow(() -> deleteFiles(files));
        log.info("Old case imported importId={} caseId={} sessions={}", id, healingCase.getId(),
                healingCase.getSessions().size());
        return new CaseImportViews.Saved(patient.getId(), healingCase.getId());
    }

    private Patient patientFor(ImportedSheet sheet, UUID healerId, CaseImportViews.Confirmation choice) {
        if (choice.patientId() != null) {
            Patient known = patients.findById(choice.patientId()).filter(p -> healerId.equals(p.getHealerId()))
                    .orElseThrow(() -> new ResourceNotFoundException("Patient", choice.patientId()));
            MedicalHistoryRequest history = sheet.history();
            // What the app already knows about a patient is newer than an old sheet, so only a gap is filled.
            if (known.getMedicalHistory() == null && history != null) {
                PatientMedicalHistory filled = new PatientMedicalHistory();
                filled.apply(history);
                filled.setPatient(known);
                known.setMedicalHistory(filled);
            }
            return known;
        }
        Patient patient = Patient.create(sheet.patient(), healerId);
        if (!choice.newPatient() && !samePhone(healerId, sheet.contact()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You already have a patient with this phone number. Choose that patient or make a new one.");
        }
        entityManager.persist(patient);
        return patient;
    }

    /** Removes an import and its files. */
    @Auditable(action = "IMPORT_CASE_REMOVE")
    public void remove(UUID id) {
        own(id);
        drop(id, false);
    }

    // --- pdfWorker's side ---

    /** Saves pdfWorker's answer. An answer to an earlier send, or for an import that is gone, is ignored. */
    public void saveResult(UUID id, CaseImportResultRequest result) {
        tx.executeWithoutResult(status -> {
            CaseImport row = imports.lockById(id).orElse(null);
            if (row == null || row.getStatus() != CaseImportStatus.READING || row.getAttempt() != result.attempt()) {
                log.info("Case import result ignored importId={} attempt={}", id, result.attempt());
                return;
            }
            if ("READ".equals(result.status())) {
                row.setResultJson(json(result.values()));
                row.setPageCount(result.pageCount());
                row.setStatus(CaseImportStatus.READY);
            } else {
                row.setFailureReason(REASONS.contains(String.valueOf(result.reason())) ? result.reason() : "UNREADABLE");
                row.setStatus(CaseImportStatus.FAILED);
            }
            log.info("Case import {} importId={} attempt={} reason={}", row.getStatus(), id, result.attempt(),
                    row.getFailureReason());
        });
    }

    /** What is wrong with a result, or null. Checked before anything is saved: pdfWorker must not send it again. */
    static String problemWith(CaseImportResultRequest result) {
        if (result == null || result.attempt() == null || result.attempt() < 1) {
            return "attempt must be 1 or more";
        }
        if ("FAILED".equals(result.status())) {
            return null;
        }
        if (!"READ".equals(result.status())) {
            return "status must be READ or FAILED";
        }
        if (result.pageCount() == null || result.pageCount() < 1 || result.pageCount() > MAX_PAGES) {
            return "pageCount must be from 1 to " + MAX_PAGES;
        }
        if (result.values() == null || result.values().size() > MAX_VALUES) {
            return "values are missing, or too many";
        }
        boolean valid = result.values().stream().allMatch(v -> v != null && v.field() != null && v.sure() != null
                && FIELD.matcher(v.field()).matches() && (v.value() == null || v.value().length() <= MAX_VALUE));
        return valid ? null : "a value has no valid field name";
    }

    // --- Background ---

    /** Sends waiting and unanswered imports again, and drops the ones nobody finished. */
    public void sweep(Duration readTimeout, int maxAttempts) {
        Instant now = Instant.now();
        PageRequest batch = PageRequest.of(0, 20);
        for (UUID id : imports.findStale(now.minus(Duration.ofMinutes(1)), now.minus(readTimeout), batch)) {
            dispatch(id, maxAttempts);
        }
        for (UUID id : imports.findExpired(now, batch)) {
            drop(id, true);
        }
    }

    /** Marks the import as sent, then sends it. Never throws: what fails here is tried again by the sweep. */
    private void dispatch(UUID id, int maxAttempts) {
        PdfWorkerClient client = pdfWorker.getIfAvailable();
        if (client == null) {
            return;
        }
        PdfWorkerClient.ImportDispatch dispatch = tx.execute(status -> {
            CaseImport row = imports.lockById(id).orElse(null);
            if (row == null || (row.getStatus() != CaseImportStatus.QUEUED
                    && row.getStatus() != CaseImportStatus.READING)) {
                return null;
            }
            if (row.getAttempt() >= maxAttempts) {
                row.setStatus(CaseImportStatus.FAILED);
                row.setFailureReason(NO_ANSWER);
                return null;
            }
            row.setStatus(CaseImportStatus.READING);
            row.setAttempt(row.getAttempt() + 1);
            row.setDispatchedAt(Instant.now());
            return new PdfWorkerClient.ImportDispatch(id.toString(), row.getAttempt(), row.sourceKey(),
                    RequestContext.correlationId());
        });
        if (dispatch == null) {
            return;
        }
        try {
            client.sendImport(dispatch);
        } catch (RuntimeException e) {
            boolean refused = e instanceof NonRetryableDispatchException;
            log.warn("Case import not sent importId={} attempt={}: {}", id, dispatch.attempt(), e.getMessage());
            tx.executeWithoutResult(status -> imports.lockById(id)
                    .filter(row -> row.getStatus() == CaseImportStatus.READING
                            && row.getAttempt() == dispatch.attempt())
                    .ifPresent(row -> {
                        row.setStatus(refused ? CaseImportStatus.FAILED : CaseImportStatus.QUEUED);
                        row.setFailureReason(refused ? NO_ANSWER : null);
                    }));
        }
    }

    private void drop(UUID id, boolean onlyExpired) {
        tx.executeWithoutResult(status -> imports.lockById(id)
                .filter(row -> row.getStatus() != CaseImportStatus.SAVED)
                .filter(row -> !onlyExpired || row.getExpiresAt().isBefore(Instant.now()))
                .ifPresent(row -> {
                    // pdfWorker may still be writing page pictures, so ask for more than were reported.
                    Set<String> files = new LinkedHashSet<>(row.storedKeys());
                    if (row.getPageCount() == 0) {
                        IntStream.rangeClosed(1, 12).forEach(page -> files.add(row.pageKey(page)));
                    }
                    imports.delete(row);
                    transactions.runAfterCommitOrNow(() -> deleteFiles(files));
                }));
    }

    // --- Helpers ---

    private UUID requireEnabled() {
        if (!flags.caseImportEnabled()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Not found");
        }
        return security.getCurrentHealerId();
    }

    /** Another healer's import reads as not there, whoever asks: nobody else has a reason to open one. */
    private CaseImport own(UUID id) {
        UUID healerId = requireEnabled();
        return imports.findById(id).filter(row -> row.getHealerId().equals(healerId))
                .orElseThrow(() -> new ResourceNotFoundException("Import", id));
    }

    private CaseImport lockReady(UUID id) {
        CaseImport row = imports.lockById(id).orElseThrow(() -> new ResourceNotFoundException("Import", id));
        requireReady(row);
        return row;
    }

    private static void requireReady(CaseImport row) {
        if (row.getStatus() != CaseImportStatus.READY) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This import isn't waiting to be checked");
        }
    }

    /** The first session's date, else the declaration's, else today. */
    private static Instant happenedOn(HealingCase healingCase) {
        return healingCase.getSessions().stream().map(HealingSession::getSessionDate).filter(Objects::nonNull)
                .min(LocalDate::compareTo).map(day -> day.atStartOfDay(ZoneOffset.UTC).toInstant())
                .orElseGet(() -> healingCase.getDeclaration().getSignedAt() != null
                        ? healingCase.getDeclaration().getSignedAt() : Instant.now());
    }

    /** The healer's patients with this number, written with or without India's country code. */
    private List<Patient> samePhone(UUID healerId, String contact) {
        if (contact == null || contact.length() < 10) {
            return List.of();
        }
        Set<String> forms = new LinkedHashSet<>(List.of(contact));
        String digits = contact.replace("+", "");
        if (digits.length() == 10 || (digits.length() == 12 && digits.startsWith("91"))) {
            String local = digits.substring(digits.length() - 10);
            forms.addAll(List.of(local, "91" + local, "+91" + local));
        }
        return patients.findByHealerIdAndContactHashIn(healerId, forms.stream().map(Patient::hashContact).toList());
    }

    private static String fullName(Patient patient) {
        return patient.getFirstName().strip() + " " + patient.getLastName().strip();
    }

    private CaseImportViews.Summary summary(CaseImport row) {
        int toCheck = (int) values(row).stream().filter(v -> v.sure() == Sure.UNSURE).count();
        return new CaseImportViews.Summary(row.getId(), row.getFileName(), row.getStatus(), row.getFailureReason(),
                toCheck, row.getCreatedAt());
    }

    private static ImportedSheet sheet(List<ReadValue> values) {
        Map<String, String> byField = new LinkedHashMap<>();
        values.forEach(v -> byField.put(v.field(), v.value()));
        return new ImportedSheet(byField);
    }

    private List<ReadValue> values(CaseImport row) {
        if (row.getResultJson() == null) {
            return List.of();
        }
        try {
            return objectMapper.readValue(row.getResultJson(), new TypeReference<List<ReadValue>>() { });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("The values of import " + row.getId() + " can't be read", e);
        }
    }

    private String json(List<ReadValue> values) {
        try {
            return objectMapper.writeValueAsString(values);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("The values of an import can't be stored", e);
        }
    }

    private static byte[] read(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Choose a PDF to import");
        }
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to read the upload", e);
        }
    }

    /** By its content, never by the name or type the browser sent. The header may follow a few stray bytes. */
    private static boolean isPdf(byte[] bytes) {
        return new String(bytes, 0, Math.min(bytes.length, 1024), StandardCharsets.ISO_8859_1).contains("%PDF-");
    }

    private static String fileName(MultipartFile file) {
        String name = Objects.requireNonNullElse(file.getOriginalFilename(), "");
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1).strip();
        return name.isEmpty() ? "Healing sheet.pdf" : name.substring(0, Math.min(name.length(), 200));
    }

    /** Best effort, off the request: a file that stays behind is logged, never an error for the healer. */
    private void deleteFiles(Iterable<String> keys) {
        try {
            fileCleanup.execute(() -> keys.forEach(key -> {
                try {
                    storage.delete(key);
                } catch (RuntimeException e) {
                    log.warn("Could not delete stored file {} of a case import: {}", key, e.toString());
                }
            }));
        } catch (RuntimeException e) {
            log.warn("Could not queue the deletion of a case import's files: {}", e.toString());
        }
    }
}
