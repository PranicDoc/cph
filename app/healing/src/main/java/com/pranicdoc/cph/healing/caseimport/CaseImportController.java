package com.pranicdoc.cph.healing.caseimport;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Importing old cases: upload a healing sheet, check what was read, save the case. */
@RestController
@RequestMapping("/api/v1/case-imports")
@RequiredArgsConstructor
public class CaseImportController {

    private final CaseImportService service;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public ResponseEntity<CaseImportViews.Summary> submit(@RequestParam("file") MultipartFile file,
            @RequestParam("patientAgreed") boolean patientAgreed) {
        return ResponseEntity.accepted().body(service.submit(file, patientAgreed));
    }

    @GetMapping
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public List<CaseImportViews.Summary> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public CaseImportViews.Detail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PutMapping("/{id}/values")
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public CaseImportViews.Detail correct(@PathVariable UUID id,
            @Valid @RequestBody CaseImportViews.Corrections corrections) {
        return service.correct(id, corrections.values());
    }

    @PostMapping("/{id}/confirm")
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public CaseImportViews.Saved confirm(@PathVariable UUID id, @RequestBody CaseImportViews.Confirmation choice) {
        return service.confirm(id, choice);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PATIENT','CREATE')")
    public ResponseEntity<Void> remove(@PathVariable UUID id) {
        service.remove(id);
        return ResponseEntity.noContent().build();
    }
}
