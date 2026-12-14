package com.pranicdoc.cph.patient.controller;

import com.pranicdoc.cph.patient.service.E2eTestDataService;
import io.swagger.v3.oas.annotations.Hidden;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Machine-only cleanup of the end-to-end tests' own patients, hidden from the API documentation. Who may call
 * it is decided by {@code E2eCleanupAuthFilter}; what may be erased, by {@link E2eTestDataService}.
 */
@Hidden
@RestController
@RequestMapping("/api/v1/internal/e2e")
@RequiredArgsConstructor
public class E2eTestDataController {

    private final E2eTestDataService testData;

    record TokenResponse(String token, long expiresInSeconds) {
    }

    @PostMapping("/token")
    public TokenResponse token() {
        return new TokenResponse(testData.issueToken(), testData.tokenTtl().toSeconds());
    }

    @DeleteMapping("/patients/{patientIdOrPatientCode}")
    public ResponseEntity<Void> delete(@PathVariable("patientIdOrPatientCode") String patientIdOrCode) {
        return testData.delete(patientIdOrCode) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
