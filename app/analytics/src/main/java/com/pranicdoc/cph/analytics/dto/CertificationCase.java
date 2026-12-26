package com.pranicdoc.cph.analytics.dto;

import java.time.LocalDate;
import java.util.UUID;

public record CertificationCase(
        UUID caseId,
        String patientFirstName,
        String patientLastName,
        String protocolName,
        LocalDate closureDate
) {}
