package com.pranicdoc.cph.healing.caseimport;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Machine-to-machine webhook: pdfWorker reports what it read from an uploaded sheet. No JWT; the
 * {@code X-Internal-Key} header is checked before this controller, as for PDF jobs. Answers as that webhook
 * does: 204 for every business outcome, 400 for a malformed body (pdfWorker stops), 503 when it could not be
 * saved (pdfWorker tries again).
 */
@RestController
@RequestMapping("/api/v1/internal/case-imports")
@RequiredArgsConstructor
@Slf4j
public class InternalCaseImportController {

    private final CaseImportService service;

    @PostMapping("/{id}/result")
    public ResponseEntity<Void> result(@PathVariable UUID id, @RequestBody CaseImportResultRequest result) {
        String problem = CaseImportService.problemWith(result);
        if (problem != null) {
            log.warn("Case import result refused importId={}: {}", id, problem);
            return ResponseEntity.badRequest().build();
        }
        try {
            service.saveResult(id, result);
            return ResponseEntity.noContent().build();
        } catch (RuntimeException e) {
            log.error("Case import result not saved importId={}; pdfWorker will retry", id, e);
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
    }
}
