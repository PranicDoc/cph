package com.pranicdoc.cph.analytics.dto;

import com.pranicdoc.cph.common.enums.CertificationLevel;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

/** The certification a healer works towards and the closed cases of each type it takes. */
public record CertificationTarget(
        @NotNull CertificationLevel level,
        @Min(0) @Max(999) int basic,
        @Min(0) @Max(999) int advanced,
        @Min(0) @Max(999) int psychotherapy,
        LocalDate countFrom
) {}
