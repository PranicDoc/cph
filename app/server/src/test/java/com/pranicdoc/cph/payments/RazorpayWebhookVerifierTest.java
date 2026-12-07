package com.pranicdoc.cph.payments;

import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import static org.assertj.core.api.Assertions.assertThat;

class RazorpayWebhookVerifierTest {

    private static final byte[] BODY = "{}".getBytes(StandardCharsets.UTF_8);

    private static String sign(String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(BODY));
    }

    @Test
    void acceptsOnlyTheMatchingSignature() throws Exception {
        var verifier = new RazorpayWebhookVerifier("wh_secret_0123456789");

        assertThat(verifier.configured()).isTrue();
        assertThat(verifier.matches(BODY, sign("wh_secret_0123456789"))).isTrue();
        assertThat(verifier.matches(BODY, sign("something_else_012345"))).isFalse();
        assertThat(verifier.matches(BODY, null)).isFalse();
    }

    @Test
    void unsetOrShortSecretRefusesEverything() throws Exception {
        for (String secret : new String[] {"", "   ", "short"}) {
            var verifier = new RazorpayWebhookVerifier(secret);
            assertThat(verifier.configured()).isFalse();
            assertThat(verifier.matches(BODY, "anything")).isFalse();
        }
    }
}
