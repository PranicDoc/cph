package com.pranicdoc.cph.common.security;

import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Record ownership. A record loaded by id is not scoped to the caller by anything else, so every service that loads
 * one for a request checks it here.
 */
@Component
@RequiredArgsConstructor
public class RecordAccess {

    private final SecurityContextUtil securityContextUtil;

    /**
     * A healer reaches only their own records, a super admin any. Anyone else, a patient link included, is told
     * the record does not exist.
     */
    public void requireOwner(UUID ownerId, String resource, Object id) {
        String role = securityContextUtil.getCurrentRole();
        if ("SUPADM".equals(role)) {
            return;
        }
        UUID healerId = securityContextUtil.getCurrentHealerIdOrNull();
        if ("PATIENT".equalsIgnoreCase(role) || healerId == null || !healerId.equals(ownerId)) {
            throw new ResourceNotFoundException(resource, id);
        }
    }
}
