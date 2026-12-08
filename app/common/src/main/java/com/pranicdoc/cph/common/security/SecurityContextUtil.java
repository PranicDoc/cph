package com.pranicdoc.cph.common.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Helper to extract tenant/healer info from the SecurityContext.
 * After JwtAuthFilter authenticates, these values are available.
 */
@Component
public class SecurityContextUtil {

    /**
     * Returns the healerId for the currently authenticated healer.
     */
    public UUID getCurrentHealerId() {
        return getTenantDetails().healerId();
    }

    public UUID getCurrentHealerIdOrNull() {
        TenantDetails details = getTenantDetailsOrNull();
        return details != null ? details.healerId() : null;
    }

    /**
     * Returns the role string for the currently authenticated healer.
     */
    public String getCurrentRole() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && !auth.getAuthorities().isEmpty()) {
            // Strip "ROLE_" prefix
            String authority = auth.getAuthorities().iterator().next().getAuthority();
            return authority.startsWith("ROLE_") ? authority.substring(5) : authority;
        }
        throw new IllegalStateException("No role found in SecurityContext");
    }

    public String getCurrentHealerEmail() {
        return SecurityContextHolder.getContext().getAuthentication().getName();
    }

    private TenantDetails getTenantDetails() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getDetails() instanceof TenantDetails details) {
            return details;
        }
        throw new IllegalStateException("No tenant context found in SecurityContext, is the user authenticated?");
    }

    private TenantDetails getTenantDetailsOrNull() {
        Authentication auth =
                SecurityContextHolder.getContext().getAuthentication();

        if (auth == null) {
            return null;
        }

        return auth.getDetails() instanceof TenantDetails details
                ? details
                : null;
    }

    /** patientId from a PATIENT_CASE token. Null for healer tokens. */
    public UUID getCurrentPatientId() {
        return getTenantDetails().patientId();
    }

    /** caseId from a PATIENT_CASE token. Null for healer tokens. */
    public UUID getCurrentCaseId() {
        return getTenantDetails().caseId();
    }

    /** The registration link a patient's self-registration session was opened from. Null for other sessions. */
    public String getCurrentRegUuid() {
        TenantDetails details = getTenantDetailsOrNull();
        return details != null ? details.regUuid() : null;
    }

    /**
     * Record carrying tenant details set by JwtAuthFilter.
     * patientId and caseId are only populated for PATIENT_CASE tokens.
     * healerId is populated for ACCESS/SELF_REG tokens; may be null for a
     * PATIENT_CASE token until 26-11 embeds the real owning healerId (D-26-04).
     * regUuid is only populated for a self-registration session (a SELF_REG token from a registration link).
     */
    public record TenantDetails(UUID healerId, UUID patientId, UUID caseId, String regUuid) {
        public TenantDetails(UUID healerId, UUID patientId, UUID caseId) {
            this(healerId, patientId, caseId, null);
        }
    }
}
