package com.pranicdoc.cph.common.security;

import lombok.extern.slf4j.Slf4j;

import java.util.UUID;

/** Reads {@code app.e2e.test-healer-id}: unset or unreadable means no test healer, so the cleanup stays off. */
@Slf4j
public final class TestHealerId {

    private TestHealerId() {
    }

    public static UUID parse(String configured) {
        if (configured == null || configured.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(configured.strip());
        } catch (IllegalArgumentException e) {
            log.warn("app.e2e.test-healer-id is not a UUID; the end-to-end cleanup stays off");
            return null;
        }
    }
}
