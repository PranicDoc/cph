package com.pranicdoc.cph.payments;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;

/**
 * Checks {@code X-Razorpay-Signature} at the public edge, so forged requests never reach
 * creditService (which verifies the same signature again). Fails closed: without a usable secret
 * nothing matches.
 */
@Component
public class RazorpayWebhookVerifier {

    private static final int MIN_SECRET_LENGTH = 16;

    private final String secret;

    // Hand-written: @Value constructor parameter.
    public RazorpayWebhookVerifier(@Value("${razorpay.webhook-secret:}") String secret) {
        this.secret = secret == null ? "" : secret;
    }

    public boolean configured() {
        return !secret.isBlank() && secret.length() >= MIN_SECRET_LENGTH;
    }

    /** HMAC-SHA256 (hex) over the exact bytes received, compared in constant time. */
    public boolean matches(byte[] rawBody, String signature) {
        if (!configured() || signature == null) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] expected = HexFormat.of().formatHex(mac.doFinal(rawBody)).getBytes(StandardCharsets.US_ASCII);
            return MessageDigest.isEqual(expected, signature.getBytes(StandardCharsets.US_ASCII));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 not available", e);
        }
    }
}
