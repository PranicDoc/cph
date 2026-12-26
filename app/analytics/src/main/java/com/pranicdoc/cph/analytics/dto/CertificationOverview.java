package com.pranicdoc.cph.analytics.dto;

import java.util.List;

/** {@code target} is null until the healer has answered; {@code progress} lists only the types that have cases. */
public record CertificationOverview(CertificationTarget target, List<TypeProgress> progress) {

    /** {@code type} is BASIC, ADVANCED, PSYCHOTHERAPY or UNSORTED (no protocol book page on the case). */
    public record TypeProgress(String type, long closed, long inProgress) {}
}
