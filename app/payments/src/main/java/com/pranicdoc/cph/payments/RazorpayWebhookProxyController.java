package com.pranicdoc.cph.payments;

import com.pranicdoc.cph.payments.dto.WebhookResult;
import com.pranicdoc.cph.payments.service.CreditService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;

/**
 * Public Razorpay webhook endpoint ({@code https://<cph-host>/cph/api/webhooks/razorpay}). There is no
 * session auth: the {@code X-Razorpay-Signature} HMAC authenticates the caller. It is checked here,
 * then the body is passed byte-for-byte to creditService, which verifies it again. Not behind the
 * checkout feature flag: a payment already taken must always be settled.
 */
@Slf4j
@RestController
@RequestMapping("/api/webhooks")
@RequiredArgsConstructor
public class RazorpayWebhookProxyController {

    /** Razorpay events are a few KB; anything far bigger is not one. */
    static final int MAX_WEBHOOK_BYTES = 256 * 1024;

    private final CreditServiceClient creditServiceClient;
    private final RazorpayWebhookVerifier verifier;
    private final CreditService creditService;

    @PostMapping("/razorpay")
    public ResponseEntity<Void> razorpay(
            HttpServletRequest request,
            @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature) throws IOException {
        // required=false + explicit 400: a missing-header exception would hit the catch-all handler as a 500.
        if (signature == null || signature.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing X-Razorpay-Signature header");
        }
        if (!verifier.configured()) {
            log.error("Razorpay webhook refused: razorpay.webhook-secret is unset or too short");
            // A non-2xx makes Razorpay redeliver once the secret is in place.
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Webhooks are not enabled");
        }
        // Read with a limit so an unauthenticated caller cannot make us buffer a huge body.
        byte[] rawBody = request.getInputStream().readNBytes(MAX_WEBHOOK_BYTES + 1);
        if (rawBody.length > MAX_WEBHOOK_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Body too large");
        }
        if (!verifier.matches(rawBody, signature)) {
            log.warn("Razorpay webhook with an invalid signature refused");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid webhook signature");
        }
        WebhookResult settled = creditServiceClient.forwardRazorpayWebhook(rawBody, signature);
        if (settled != null && "HEALER".equals(settled.ownerType())) {
            creditService.refreshAfterPayment(settled.ownerId());
        }
        return ResponseEntity.ok().build();
    }
}
