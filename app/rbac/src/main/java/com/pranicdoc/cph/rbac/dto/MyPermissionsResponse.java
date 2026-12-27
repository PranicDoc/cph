package com.pranicdoc.cph.rbac.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * What the signed-in user may do, for the UI to decide which screens and menu items to show.
 * The server still checks every request; this only hides what would be refused.
 *
 * @param grants      resource name to the verbs granted on it, across every role the user holds
 * @param elevations  master-data resource name to when the user's "unlock shared entries" ends
 * @param caseReviewEnabled whether the case-review workflow is switched on for everyone (global flag)
 * @param razorpayCheckoutEnabled whether this user may pay online for a paid package
 * @param autoRenewEnabled    whether this user may choose auto-renew
 * @param caseImportEnabled   whether this user may import old cases from a PDF
 */
public record MyPermissionsResponse(Map<String, List<String>> grants, Map<String, Instant> elevations,
                                    boolean caseReviewEnabled, boolean razorpayCheckoutEnabled,
                                    boolean autoRenewEnabled, boolean caseImportEnabled) {
}
