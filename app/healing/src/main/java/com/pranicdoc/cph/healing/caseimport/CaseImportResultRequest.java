package com.pranicdoc.cph.healing.caseimport;

import java.util.List;

/**
 * What pdfWorker reports when it is done with an uploaded sheet: the body of
 * {@code POST /api/v1/internal/case-imports/{id}/result}.
 *
 * @param attempt   the send this answers
 * @param status    READ or FAILED
 * @param pageCount pages it stored a picture of, as {@code case-imports/{id}/page-N.jpg} (READ)
 * @param reason    why it could not be read (FAILED); see {@link CaseImportService#REASONS}
 */
public record CaseImportResultRequest(Integer attempt, String status, Integer pageCount, List<ReadValue> values,
        String reason) {
}
