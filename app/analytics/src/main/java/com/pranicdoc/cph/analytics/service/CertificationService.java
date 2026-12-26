package com.pranicdoc.cph.analytics.service;

import com.pranicdoc.cph.analytics.dto.CertificationCase;
import com.pranicdoc.cph.analytics.dto.CertificationOverview;
import com.pranicdoc.cph.analytics.dto.CertificationOverview.TypeProgress;
import com.pranicdoc.cph.analytics.dto.CertificationTarget;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.dto.PageResponse;
import com.pranicdoc.cph.common.enums.CertificationLevel;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** A healer's certification target and how far their closed cases have got towards it. */
@Service
@RequiredArgsConstructor
public class CertificationService {

    private final HealerRepository healers;
    private final CaseRepository cases;

    @Transactional(readOnly = true)
    public CertificationOverview overview(UUID healerId) {
        return overview(find(healerId));
    }

    @Auditable(action = "SET_CERTIFICATION_TARGET")
    @Transactional
    public CertificationOverview setTarget(UUID healerId, CertificationTarget target) {
        boolean none = target.level() == CertificationLevel.NONE;
        if (!none && target.basic() + target.advanced() + target.psychotherapy() == 0) {
            throw new IllegalArgumentException("Enter at least one case to complete");
        }
        Healer healer = find(healerId);
        healer.setCertificationLevel(target.level());
        healer.setCertificationBasic(none ? 0 : target.basic());
        healer.setCertificationAdvanced(none ? 0 : target.advanced());
        healer.setCertificationPsychotherapy(none ? 0 : target.psychotherapy());
        healer.setCertificationFrom(none ? null : target.countFrom());
        return overview(healers.save(healer));
    }

    @Transactional(readOnly = true)
    public PageResponse<CertificationCase> closedCases(UUID healerId, String type, Pageable pageable) {
        return PageResponse.from(cases.findCertificationCases(healerId, type, countFrom(find(healerId)), pageable)
                .map(c -> new CertificationCase(c.getCaseId(), c.getPatientFirstName(), c.getPatientLastName(),
                        c.getProtocolName(), c.getClosureDate())));
    }

    private CertificationOverview overview(Healer healer) {
        CertificationLevel level = healer.getCertificationLevel();
        if (level == null) return new CertificationOverview(null, List.of());
        CertificationTarget target = new CertificationTarget(level, healer.getCertificationBasic(),
                healer.getCertificationAdvanced(), healer.getCertificationPsychotherapy(), healer.getCertificationFrom());
        if (level == CertificationLevel.NONE) return new CertificationOverview(target, List.of());
        return new CertificationOverview(target, cases.countCertificationCases(healer.getId(), countFrom(healer)).stream()
                .map(c -> new TypeProgress(c.getCaseType(), c.getClosed(), c.getInProgress()))
                .toList());
    }

    /** A real date even when none is set, so the queries need no null check on their parameter. */
    private static LocalDate countFrom(Healer healer) {
        return healer.getCertificationFrom() == null ? LocalDate.EPOCH : healer.getCertificationFrom();
    }

    private Healer find(UUID healerId) {
        return healers.findById(healerId).orElseThrow(() -> new ResourceNotFoundException("Healer", healerId));
    }
}
