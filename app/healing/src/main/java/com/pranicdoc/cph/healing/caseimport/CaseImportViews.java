package com.pranicdoc.cph.healing.caseimport;

import com.pranicdoc.cph.common.enums.CaseImportStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** What the import screens send and receive. */
public final class CaseImportViews {

    private CaseImportViews() {
    }

    /** One line of the healer's list. {@code toCheck} counts the values still marked unsure. */
    public record Summary(UUID id, String fileName, CaseImportStatus status, String failureReason, int toCheck,
            Instant createdAt) {
    }

    /**
     * The check screen: every value, a short-lived link to each page's picture, and the healer's patients
     * who already have the same phone number.
     */
    public record Detail(UUID id, String fileName, CaseImportStatus status, String failureReason, UUID caseId,
            List<String> pageImages, List<ReadValue> values, List<SamePhone> samePhone) {
    }

    public record SamePhone(UUID patientId, String name, String patientCode) {
    }

    /** Values the healer corrected or confirmed, by field name. */
    public record Corrections(@NotNull @Size(max = 2000) Map<String, String> values) {
    }

    /** {@code patientId} adds the case to that patient; {@code newPatient} makes one though the phone is known. */
    public record Confirmation(UUID patientId, boolean newPatient) {
    }

    public record Saved(UUID patientId, UUID caseId) {
    }
}
