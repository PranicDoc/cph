package com.pranicdoc.cph.healing.model;

import com.github.f4b6a3.uuid.UuidCreator;
import com.pranicdoc.cph.common.encryption.EncryptedStringConverter;
import com.pranicdoc.cph.common.enums.CaseImportStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One old case being imported from a PDF of the healing data sheet. Deliberately not a {@code BaseEntity}:
 * that would copy the patient's details into an audit-history table, where clearing them here would not reach.
 */
@Entity
@Table(name = "case_import")
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class CaseImport {

    /** How long an import nobody finished is kept, with its files. */
    public static final Duration KEPT_FOR = Duration.ofDays(30);

    /** Pages of a PDF that are read; the same limit as pdfWorker's. */
    public static final int MAX_PAGES = 60;

    @Id
    @Column(name = "id", updatable = false, nullable = false, columnDefinition = "uuid")
    private UUID id;

    @Column(name = "healer_id", updatable = false, nullable = false, columnDefinition = "uuid")
    private UUID healerId;

    @Convert(converter = EncryptedStringConverter.class)
    @Column(name = "file_name", columnDefinition = "TEXT")
    private String fileName; // 🔒

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private CaseImportStatus status;

    @Column(name = "failure_reason", length = 40)
    private String failureReason;

    /** Counts every send to pdfWorker, so a late answer to an earlier one is ignored. */
    @Column(name = "attempt", nullable = false)
    private int attempt;

    @Column(name = "dispatched_at")
    private Instant dispatchedAt;

    /** Pictures of the pages, one stored file each. */
    @Column(name = "page_count", nullable = false)
    private int pageCount;

    @Convert(converter = EncryptedStringConverter.class)
    @Column(name = "result_json", columnDefinition = "TEXT")
    private String resultJson; // 🔒

    /** The upload time: the screen uploads only once the healer ticks that the patient agreed. */
    @Column(name = "patient_agreed_at", updatable = false, nullable = false)
    private Instant patientAgreedAt;

    @Column(name = "healing_case_id", columnDefinition = "uuid")
    private UUID healingCaseId;

    @Column(name = "created_at", updatable = false, nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Version
    @Column(name = "version", nullable = false)
    private long version;

    public static CaseImport create(UUID healerId, String fileName) {
        CaseImport row = new CaseImport();
        Instant now = Instant.now();
        row.id = UuidCreator.getTimeOrderedEpoch();
        row.healerId = healerId;
        row.fileName = fileName;
        row.status = CaseImportStatus.QUEUED;
        row.patientAgreedAt = now;
        row.createdAt = now;
        row.updatedAt = now;
        row.expiresAt = now.plus(KEPT_FOR);
        return row;
    }

    @PreUpdate
    void touch() {
        updatedAt = Instant.now();
    }

    public String sourceKey() {
        return folder() + "source.pdf";
    }

    /** The picture of page {@code page}, counted from 1. pdfWorker writes these, so both sides agree on the name. */
    public String pageKey(int page) {
        return folder() + "page-" + page + ".jpg";
    }

    /**
     * Every stored file of this import. Without a result pdfWorker may still have stored some pages, so all it
     * could have made are named: deleting one that isn't there does nothing.
     */
    public List<String> storedKeys() {
        List<String> keys = new ArrayList<>();
        keys.add(sourceKey());
        for (int page = 1; page <= (pageCount == 0 ? MAX_PAGES : pageCount); page++) {
            keys.add(pageKey(page));
        }
        return keys;
    }

    /** Drops the patient's details, once the case holds them. */
    public void clearDetails() {
        fileName = null;
        resultJson = null;
    }

    private String folder() {
        return "case-imports/" + id + "/";
    }
}
