package com.pranicdoc.cph.admin;

import com.pranicdoc.cph.payments.CreditServiceClient;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Coupons, super admin only: besides the permission, every route insists on the super-admin role, so
 * no grant to another role can open it.
 */
@RestController
@RequestMapping("/api/admin/credit/coupons")
@RequiredArgsConstructor
public class AdminCouponController {

    private final CreditServiceClient client;
    private final AdminAuthz adminAuthz;

    @GetMapping
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','READ')")
    public ResponseEntity<String> list() {
        return forward(HttpMethod.GET, "/credits/admin/coupons", null, null);
    }

    @PostMapping
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','CREATE')")
    public ResponseEntity<String> create(
            @RequestBody String body,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {
        return forward(HttpMethod.POST, "/credits/admin/coupons", body, idempotencyKey);
    }

    @PutMapping("/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','UPDATE')")
    public ResponseEntity<String> update(@PathVariable UUID id, @RequestBody String body) {
        return forward(HttpMethod.PUT, "/credits/admin/coupons/{id}", body, null, id);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@rbacAuthz.hasPermission('PACKAGES','DELETE')")
    public ResponseEntity<String> delete(@PathVariable UUID id) {
        return forward(HttpMethod.DELETE, "/credits/admin/coupons/{id}", null, null, id);
    }

    private ResponseEntity<String> forward(HttpMethod method, String uri, String body, String key, Object... vars) {
        adminAuthz.assertSuperAdmin();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .body(client.exchange(method, uri, body, key, vars));
    }
}
