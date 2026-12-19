package com.pranicdoc.cph.auth.dto;

/**
 * GET /api/v1/auth/me: who the session belongs to, and whether it may open the admin app.
 *
 * @param id          the session's subject (a healer id, or a patient id for a patient link)
 * @param role        the session's role without the {@code ROLE_} prefix (HEALER, SUPADM, PATIENT)
 * @param adminAccess true only for a super admin (SUPADM). The UI shows the Admin entry and opens
 *                    the /admin routes only when this is true; every admin API checks it again.
 */
public record MeResponse(String id, String role, boolean adminAccess) {

    public static MeResponse of(String id, String role) {
        return new MeResponse(id, role, "SUPADM".equals(role));
    }
}
