package com.pranicdoc.cph.analytics.controller;

import com.pranicdoc.cph.analytics.dto.CertificationCase;
import com.pranicdoc.cph.analytics.dto.CertificationOverview;
import com.pranicdoc.cph.analytics.dto.CertificationTarget;
import com.pranicdoc.cph.analytics.service.CertificationService;
import com.pranicdoc.cph.common.dto.PageResponse;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in healer's own certification tracker; like the dashboard, it needs no extra permission. */
@RestController
@RequestMapping("/api/v1/certification")
@RequiredArgsConstructor
public class CertificationController {

    private final CertificationService certificationService;
    private final SecurityContextUtil securityContextUtil;

    @GetMapping
    public CertificationOverview getOverview() {
        return certificationService.overview(securityContextUtil.getCurrentHealerId());
    }

    @PutMapping
    public CertificationOverview setTarget(@Valid @RequestBody CertificationTarget target) {
        return certificationService.setTarget(securityContextUtil.getCurrentHealerId(), target);
    }

    /** The closed cases behind one count: BASIC, ADVANCED, PSYCHOTHERAPY or UNSORTED. */
    @GetMapping("/cases")
    public PageResponse<CertificationCase> getCases(@RequestParam String type, @PageableDefault(size = 10) Pageable pageable) {
        return certificationService.closedCases(securityContextUtil.getCurrentHealerId(), type, pageable);
    }
}
