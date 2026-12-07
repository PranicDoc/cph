package com.pranicdoc.cph.payments;

import com.pranicdoc.cph.common.dto.ApiResponse;
import com.pranicdoc.cph.payments.dto.CouponQuoteCommand;
import com.pranicdoc.cph.payments.dto.SubscribeCommand;
import com.pranicdoc.cph.payments.dto.SubscriptionConfirmCommand;
import com.pranicdoc.cph.payments.service.SubscriptionProxyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/** Coupon previews and auto-renew, gated like the other purchase routes. */
@RestController
@RequestMapping("/api/credits")
@RequiredArgsConstructor
public class SubscriptionProxyController {

    private final SubscriptionProxyService subscriptions;

    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','WRITE')")
    @PostMapping("/coupons/quote")
    public ResponseEntity<String> quote(@Valid @RequestBody CouponQuoteCommand command) {
        return json(HttpStatus.OK, subscriptions.quoteCoupon(command));
    }

    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','WRITE')")
    @PostMapping("/subscriptions")
    public ResponseEntity<String> subscribe(
            @Valid @RequestBody SubscribeCommand command,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing X-Idempotency-Key header");
        }
        return json(HttpStatus.CREATED, subscriptions.subscribe(command, idempotencyKey));
    }

    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','WRITE')")
    @PostMapping("/subscriptions/{id}/confirm")
    public ResponseEntity<String> confirm(@PathVariable UUID id,
                                          @Valid @RequestBody SubscriptionConfirmCommand command) {
        return json(HttpStatus.OK, subscriptions.confirm(id, command));
    }

    /** {@code data} is the subscription's JSON, or null when there is none. */
    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNTS','READ')")
    @GetMapping("/subscriptions/current")
    public ResponseEntity<ApiResponse<String>> current() {
        return ResponseEntity.ok(ApiResponse.of(subscriptions.current()));
    }

    @PreAuthorize("@rbacAuthz.hasPermission('CREDIT_ACCOUNT_TRANSACTIONS','WRITE')")
    @PostMapping("/subscriptions/cancel")
    public ResponseEntity<Void> cancel() {
        subscriptions.cancel();
        return ResponseEntity.noContent().build();
    }

    private static ResponseEntity<String> json(HttpStatus status, String body) {
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(body);
    }
}
