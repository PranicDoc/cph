package com.pranicdoc.cph.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Admin proxy controller — forwards requests to creditService with RBAC + ABAC enforced.
 *
 * Solo-healer world (D-26-02): the only remaining privilege tier is SUPADM
 * (cross-healer, unscoped) vs. an ordinary healer (own healerId only). There
 * is no clinic-scoped ADMIN tier — that concept no longer exists.
 *
 * RBAC layers (Phase 40 cutover, D-01/D-02):
 *   Every endpoint carries a bare dynamic gate — a {@code @PreAuthorize} whose
 *   sole expression is {@code @rbacAuthz.hasPermission('RESOURCE','VERB')} with
 *   no {@code hasRole} / {@code hasAnyRole} prefix and no boolean AND. SUPADM
 *   passes every gate via the single {@code "SUPADM".equals(...)} short-circuit
 *   inside {@link com.pranicdoc.cph.rbac.RbacAuthz}; every other caller passes
 *   only if granted the named (resource, verb) pair. No {@code ADMIN} role
 *   literal remains in this file — the packages/config gates map to
 *   {@code PACKAGES} / {@code GLOBAL_CONFIG}, the account gates to
 *   {@code CREDIT_ACCOUNTS:ADMIN} / {@code CREDIT_ACCOUNT_TRANSACTIONS:ADMIN} (by default
 *   SUPADM only: a healer's own-account verbs READ/CREATE/WRITE do not open them). Authentication
 *   is still enforced by {@code SecurityConfig}'s {@code .anyRequest().authenticated()}.
 *
 * ABAC:
 *   AdminAuthz.assertHealerAccess(healerId)   — an ordinary healer can only touch their own account
 *   AdminAuthz.healerScopeFilter()            — scopes list queries for a non-SUPADM caller to their own healerId
 *
 * The X-Api-Key is added by creditServiceRestClient default header (never exposed to browser).
 * Request bodies travel as JSON strings, not creditService DTOs; account routes set the owner fields from the path.
 */
@RestController
@RequestMapping("/api/admin/credit")
@RequiredArgsConstructor
public class AdminCreditController {

    @Qualifier("creditServiceRestClient")
    private final RestClient creditServiceRestClient;

    private final AdminAuthz adminAuthz;
    private final HealerRepository healerRepository;
    private final ObjectMapper objectMapper;
    private final CreditGateService creditGateService;

    // ─── Packages (SUPADM only) ───────────────────────────────────────────────

    @GetMapping("/packages")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','READ')")
    public ResponseEntity<String> listAllPackages() {
        String body = creditServiceRestClient.get()
                .uri("/credits/admin/packages")
                .retrieve()
                .body(String.class);
        return ResponseEntity.ok(body);
    }

    @PostMapping("/packages")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','CREATE')")
    public ResponseEntity<String> createPackage(
            @RequestBody String body,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {
        return ResponseEntity.ok(creditServiceRestClient.post()
                .uri("/credits/admin/packages")
                .headers(h -> {
                    if (idempotencyKey != null && !idempotencyKey.isBlank()) h.set("X-Idempotency-Key", idempotencyKey);
                })
                .body(body)
                .retrieve()
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class));
    }

    @PutMapping("/packages/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','UPDATE')")
    public ResponseEntity<String> updatePackage(@PathVariable UUID id, @RequestBody String body) {
        return ResponseEntity.ok(creditServiceRestClient.put()
                .uri("/credits/admin/packages/{id}", id)
                .body(body)
                .retrieve()
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class));
    }

    // Hard delete; creditService answers 409 while an account is on the plan (disable it instead).
    // Enable/disable is the PUT above with {"active": true|false}.
    @DeleteMapping("/packages/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','DELETE')")
    public ResponseEntity<String> deletePackage(@PathVariable UUID id) {
        return ResponseEntity.ok(creditServiceRestClient.delete()
                .uri("/credits/admin/packages/{id}", id)
                .retrieve()
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class));
    }

    // ─── Top-up packs (SUPADM only) ──────────────────────────────────────────

    @GetMapping("/topup-packs")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','READ')")
    public ResponseEntity<String> listTopupPacks() {
        return ResponseEntity.ok(creditServiceRestClient.get()
                .uri("/credits/admin/topup-packs")
                .retrieve()
                .body(String.class));
    }

    @PostMapping("/topup-packs")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','CREATE')")
    public ResponseEntity<String> createTopupPack(
            @RequestBody String body,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {
        return forwardWrite(creditServiceRestClient.post()
                .uri("/credits/admin/topup-packs")
                .headers(h -> {
                    if (idempotencyKey != null && !idempotencyKey.isBlank()) h.set("X-Idempotency-Key", idempotencyKey);
                })
                .body(body)
                .retrieve());
    }

    @PutMapping("/topup-packs/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','UPDATE')")
    public ResponseEntity<String> updateTopupPack(@PathVariable UUID id, @RequestBody String body) {
        return forwardWrite(creditServiceRestClient.put()
                .uri("/credits/admin/topup-packs/{id}", id)
                .body(body)
                .retrieve());
    }

    @DeleteMapping("/topup-packs/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','DELETE')")
    public ResponseEntity<String> deleteTopupPack(@PathVariable UUID id) {
        return forwardWrite(creditServiceRestClient.delete()
                .uri("/credits/admin/topup-packs/{id}", id)
                .retrieve());
    }

    /** Passes creditService's own error status and message through instead of a 500. */
    private ResponseEntity<String> forwardWrite(RestClient.ResponseSpec response) {
        return ResponseEntity.ok(response
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class));
    }

    // ─── Global config (SUPADM only) ─────────────────────────────────────────

    @GetMapping("/config")
    @PreAuthorize("@rbacAuthz.hasPermission('GLOBAL_CONFIG','READ')")
    public ResponseEntity<String> listConfig() {
        return ResponseEntity.ok(creditServiceRestClient.get()
                .uri("/credits/admin/config")
                .retrieve()
                .body(String.class));
    }

    // updateConfig uses UPDATE, not WRITE — GLOBAL_CONFIG does not support WRITE.
    @PutMapping("/config/{key}")
    @PreAuthorize("@rbacAuthz.hasPermission('GLOBAL_CONFIG','UPDATE')")
    public ResponseEntity<String> updateConfig(@PathVariable String key, @RequestBody String body) {
        return ResponseEntity.ok(creditServiceRestClient.put()
                .uri("/credits/admin/config/{key}", key)
                .body(body)
                .retrieve()
                .body(String.class));
    }

    // ─── Accounts (CREDIT_ACCOUNTS:ADMIN, ABAC scoped) ──────────────────────────────

    /**
     * List accounts. An ordinary healer sees only their own HEALER account.
     * SUPADM sees all (no ownerType/ownerId filter injected).
     */
    @GetMapping("/accounts")
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNTS','ADMIN')")
    public ResponseEntity<String> listAccounts(
            @RequestParam(required = false) String ownerType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID healerFilter = adminAuthz.healerScopeFilter();

        String body;
        if (healerFilter != null) {
            // Ordinary healer: scope to their own HEALER account only
            body = creditServiceRestClient.get()
                    .uri("/credits/admin/accounts?ownerType=HEALER&ownerId={id}&page={p}&size={s}",
                            healerFilter, page, size)
                    .retrieve()
                    .body(String.class);
        } else if (ownerType != null) {
            // SUPADM: pass caller's filter
            body = creditServiceRestClient.get()
                    .uri("/credits/admin/accounts?page={p}&size={s}&ownerType={ot}", page, size, ownerType)
                    .retrieve()
                    .body(String.class);
        } else {
            body = creditServiceRestClient.get()
                    .uri("/credits/admin/accounts?page={p}&size={s}", page, size)
                    .retrieve()
                    .body(String.class);
        }

        return ResponseEntity.ok(withHealerNames(body));
    }

    /**
     * creditService only knows owner_id (a UUID); it has no visibility into healer
     * identity. Inject an owner_name field for HEALER-type accounts so the admin UI
     * doesn't have to show raw UUIDs. Best-effort — falls back to the raw body if the
     * upstream shape ever changes, since name display isn't critical to the accounts list.
     */
    private String withHealerNames(String body) {
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode content = root.path("content");
            if (!content.isArray()) {
                return body;
            }

            Set<UUID> healerIds = new HashSet<>();
            for (JsonNode account : content) {
                if ("HEALER".equalsIgnoreCase(account.path("owner_type").asText())) {
                    healerIds.add(UUID.fromString(account.path("owner_id").asText()));
                }
            }
            if (healerIds.isEmpty()) {
                return body;
            }

            Map<UUID, String> namesById = healerRepository.findAllById(healerIds).stream()
                    .collect(Collectors.toMap(Healer::getId, Healer::getFullName));

            for (JsonNode account : content) {
                if (account instanceof ObjectNode accountNode
                        && "HEALER".equalsIgnoreCase(account.path("owner_type").asText())) {
                    UUID ownerId = UUID.fromString(account.path("owner_id").asText());
                    accountNode.put("owner_name", namesById.get(ownerId));
                }
            }
            return objectMapper.writeValueAsString(root);
        } catch (Exception e) {
            return body;
        }
    }

    // ─── Transactions (CREDIT_ACCOUNT_TRANSACTIONS:ADMIN, ABAC scoped) ──────────────────────────

    @GetMapping("/accounts/{ownerType}/{ownerId}/transactions")
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','ADMIN')")
    public ResponseEntity<String> getTransactions(
            @PathVariable String ownerType,
            @PathVariable UUID ownerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        enforceOwnerAccess(ownerType, ownerId);
        return ResponseEntity.ok(creditServiceRestClient.get()
                .uri("/credits/transactions?ownerType={ot}&ownerId={id}&page={p}&size={s}",
                        ownerType, ownerId, page, size)
                .retrieve()
                .body(String.class));
    }

    // ─── Manual adjustment (CREDIT_ACCOUNT_TRANSACTIONS:ADMIN, ABAC scoped) ─────────────────────

    // Manual adjustment needs ADMIN, not WRITE: every healer holds WRITE to buy credits, and
    // with WRITE here they could top up their own account for free.
    @PostMapping("/accounts/{ownerType}/{ownerId}/adjust")
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','ADMIN')")
    public ResponseEntity<String> adjust(
            @PathVariable String ownerType,
            @PathVariable UUID ownerId,
            @RequestBody String body,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {
        enforceOwnerAccess(ownerType, ownerId);
        String forwarded = withPathOwner(body, "ownerType", "ownerId", ownerType, ownerId);
        // A key, when sent, lets creditService drop a retried adjustment. It is not required, so
        // today's admin screen (which sends none) keeps working.
        String result = creditServiceRestClient.post()
                .uri("/credits/adjust")
                .headers(h -> {
                    if (idempotencyKey != null && !idempotencyKey.isBlank()) h.set("X-Idempotency-Key", idempotencyKey);
                })
                .body(forwarded)
                .retrieve()
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class);
        clearExhaustedIfHealer(ownerType, ownerId);
        return ResponseEntity.ok(result);
    }

    // ─── Custom plan (SUPADM only) ───────────────────────────────────────────────────────────────

    // Replaces the healer's plan with a super-admin-defined one (tag, credits, expiry). The RBAC
    // gate is the same ADMIN verb as adjust, but the call also insists on SUPADM so it cannot be
    // opened to another role by a grant.
    @PostMapping("/accounts/{ownerType}/{ownerId}/custom-plan")
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','ADMIN')")
    public ResponseEntity<String> grantCustomPlan(
            @PathVariable String ownerType,
            @PathVariable UUID ownerId,
            @RequestBody String body) {
        adminAuthz.assertSuperAdmin();
        String forwarded = withPathOwner(body, "owner_type", "owner_id", ownerType, ownerId);
        String result = creditServiceRestClient.post()
                .uri("/credits/admin/accounts/custom-plan")
                .body(forwarded)
                .retrieve()
                .onStatus(org.springframework.http.HttpStatusCode::isError, (req, resp) -> {
                    throw UpstreamErrors.toException(resp.getStatusCode(),
                            new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8),
                            objectMapper);
                })
                .body(String.class);
        clearExhaustedIfHealer(ownerType, ownerId);
        return ResponseEntity.ok(result);
    }

    // ─── PAYG toggle (CREDIT_ACCOUNT_TRANSACTIONS:ADMIN, ABAC scoped) ───────────────────────────

    // PAYG is an admin setting on the account; ADMIN for the same reason as adjust.
    @PutMapping("/accounts/{ownerType}/{ownerId}/payg")
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','ADMIN')")
    public ResponseEntity<String> togglePayg(
            @PathVariable String ownerType,
            @PathVariable UUID ownerId,
            @RequestBody String body) {
        enforceOwnerAccess(ownerType, ownerId);
        String forwarded = withPathOwner(body, "ownerType", "ownerId", ownerType, ownerId);
        String result = creditServiceRestClient.put()
                .uri("/credits/accounts/payg")
                .body(forwarded)
                .retrieve()
                .body(String.class);
        clearExhaustedIfHealer(ownerType, ownerId);
        return ResponseEntity.ok(result);
    }

    // The healer may be able to start cases again: let the next unlock ask creditService.
    private void clearExhaustedIfHealer(String ownerType, UUID ownerId) {
        if ("HEALER".equalsIgnoreCase(ownerType)) {
            creditGateService.clearExhausted(ownerId);
        }
    }

    // The account acted on is the one in the path (the one access was checked for), whatever the body says.
    private String withPathOwner(String body, String typeField, String idField, String ownerType, UUID ownerId) {
        try {
            ObjectNode payload = (ObjectNode) objectMapper.readTree(body);
            payload.put(typeField, ownerType.toUpperCase(Locale.ROOT));
            payload.put(idField, ownerId.toString());
            return objectMapper.writeValueAsString(payload);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid request body");
        }
    }

    // ─── ABAC helper ─────────────────────────────────────────────────────────

    private void enforceOwnerAccess(String ownerType, UUID ownerId) {
        if ("HEALER".equalsIgnoreCase(ownerType)) {
            adminAuthz.assertHealerAccess(ownerId);
        } else {
            adminAuthz.assertSuperAdmin();
        }
    }
}
