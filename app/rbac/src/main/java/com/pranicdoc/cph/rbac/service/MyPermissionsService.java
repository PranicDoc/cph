package com.pranicdoc.cph.rbac.service;

import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.rbac.RbacAuthz;
import com.pranicdoc.cph.rbac.dto.MyPermissionsResponse;
import com.pranicdoc.cph.rbac.model.Operation;
import com.pranicdoc.cph.rbac.model.Resource;
import com.pranicdoc.cph.review.repository.ReviewerAssignmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * The signed-in user's own permissions, read with the same rules as {@link RbacAuthz}: the
 * super admin holds every supported verb of every resource, everyone else the union of their
 * roles' grants. Returned as plain grants so the UI only ever checks permissions. A caller assigned
 * as someone's case reviewer also gets CASE:REVIEW here, matching {@code ReviewAuthz}, which opens the
 * review routes to them without a role grant.
 */
@Service
@RequiredArgsConstructor
public class MyPermissionsService {

    /**
     * The super admin's grants: every supported verb of every resource. Built once from the
     * {@link Resource} enum when the class loads; adding a resource is a code change and a
     * deploy anyway, so there is nothing to recompute per request.
     */
    private static final Map<String, List<String>> ALL_GRANTS = allGrants();

    private static final List<Resource> MASTER_DATA = List.of(
            Resource.MASTER_DATA_CHAKRAS, Resource.MASTER_DATA_COLORS, Resource.MASTER_DATA_PROTOCOLS);

    /** Master-data verbs only the super admin may use; see SecurityConfig. */
    private static final Set<String> SUPADM_ONLY_VERBS = Set.of(Operation.IMPORT.name(), Operation.ELEVATE.name());

    private final RbacAuthz rbacAuthz;
    private final SecurityContextUtil securityContextUtil;
    private final RolePermissionLookupService lookupService;
    private final FeatureFlags featureFlags;
    private final ReviewerAssignmentRepository assignments;

    public MyPermissionsResponse current() {
        if (rbacAuthz.isSuperAdmin()) {
            return new MyPermissionsResponse(ALL_GRANTS, Map.of(), featureFlags.caseReviewEnabled(),
                    featureFlags.razorpayCheckoutEnabled(), featureFlags.autoRenewEnabled(),
                    featureFlags.caseImportEnabled());
        }
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Map<String, List<String>> grants = new TreeMap<>();
        lookupService.effectiveGrants(healerId)
                .forEach((resource, operations) -> grants.put(resource.name(), names(operations)));
        if (assignments.existsByReviewerId(healerId)) {
            grants.merge(Resource.CASE.name(), names(List.of(Operation.REVIEW)), MyPermissionsService::union);
        }
        // Bulk import and "unlock shared entries" are SUPADM-only on the server (SecurityConfig),
        // whatever a role grants, so they are not reported to anyone else either.
        for (Resource resource : MASTER_DATA) {
            grants.computeIfPresent(resource.name(), (name, verbs) -> {
                List<String> kept = verbs.stream().filter(v -> !SUPADM_ONLY_VERBS.contains(v)).toList();
                return kept.isEmpty() ? null : kept;
            });
        }
        return new MyPermissionsResponse(grants, Map.of(),
                featureFlags.caseReviewEnabled(), featureFlags.razorpayCheckoutEnabled(),
                featureFlags.autoRenewEnabled(), featureFlags.caseImportEnabled());
    }

    /** Both verb-name lists, without duplicates, in {@link Operation} order. */
    private static List<String> union(List<String> held, List<String> added) {
        return names(Stream.concat(held.stream(), added.stream())
                .distinct()
                .map(Operation::valueOf)
                .toList());
    }

    private static Map<String, List<String>> allGrants() {
        Map<String, List<String>> grants = new TreeMap<>();
        for (Resource resource : Resource.values()) {
            grants.put(resource.name(), names(resource.getSupportedOperations()));
        }
        return Collections.unmodifiableMap(grants);
    }

    private static List<String> names(Collection<Operation> operations) {
        return operations.stream()
                .sorted(Comparator.comparingInt(Operation::ordinal))
                .map(Operation::name)
                .toList();
    }
}
