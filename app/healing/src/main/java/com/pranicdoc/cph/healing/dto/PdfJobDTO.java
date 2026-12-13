package com.pranicdoc.cph.healing.dto;

import com.pranicdoc.cph.review.dto.CaseReviewStatusResponse;

import java.time.Instant;
import java.util.UUID;

public record PdfJobDTO(
        UUID healingCaseId,
        String fileUrl,
        Instant completedAt,
        /** Review state of the case, so the list can show its Submit button at once; null when review is off. */
        CaseReviewStatusResponse review
) {
}
