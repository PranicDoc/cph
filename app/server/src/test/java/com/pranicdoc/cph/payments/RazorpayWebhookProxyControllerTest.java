package com.pranicdoc.cph.payments;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.exception.GlobalExceptionHandler;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.OAuth2AuthenticationSuccessHandler;
import com.pranicdoc.cph.common.security.SecurityConfig;
import com.pranicdoc.cph.common.tenant.TenantInterceptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.AdditionalMatchers.aryEq;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The public Razorpay webhook proxy: no auth, no CSRF, body forwarded byte-for-byte. */
@WebMvcTest(RazorpayWebhookProxyController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class, RazorpayWebhookVerifier.class})
@TestPropertySource(properties = "razorpay.webhook-secret=" + RazorpayWebhookProxyControllerTest.SECRET)
@ActiveProfiles("test")
class RazorpayWebhookProxyControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CreditServiceClient creditServiceClient;

    @MockitoBean
    private com.pranicdoc.cph.payments.service.CreditService creditService;

    @MockitoBean
    private JwtService jwtService;
    @MockitoBean
    private TenantInterceptor tenantInterceptor;
    @MockitoBean
    private HealerCacheService healerCacheService;
    @MockitoBean
    private OAuth2AuthenticationSuccessHandler oAuth2AuthenticationSuccessHandler;

    // Deliberately odd whitespace/unicode: the signature is over these exact bytes.
    private static final byte[] RAW = "{ \"event\" :\"payment.captured\",\n \"note\":\"café\" }  "
            .getBytes(StandardCharsets.UTF_8);

    static final String SECRET = "wh_secret_0123456789";

    private static String sign(byte[] body, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(body));
    }

    private void deliverSigned() throws Exception {
        mockMvc.perform(post("/api/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", sign(RAW, SECRET))
                        .content(RAW))
                .andExpect(status().isOk());
    }

    @Test
    void settledHealerPayment_refreshesWhatCphCached() throws Exception {
        java.util.UUID healerId = java.util.UUID.randomUUID();
        when(creditServiceClient.forwardRazorpayWebhook(any(), any()))
                .thenReturn(new com.pranicdoc.cph.payments.dto.WebhookResult("HEALER", healerId));

        deliverSigned();

        verify(creditService).refreshAfterPayment(healerId);
    }

    @Test
    void eventThatSettledNobody_refreshesNothing() throws Exception {
        deliverSigned();

        verify(creditService, never()).refreshAfterPayment(any());
    }

    @Test
    void wrongSignature_returns400_andNothingForwarded() throws Exception {
        for (String bad : new String[] {sign(RAW, "another_secret_0123456"), "sig-abc"}) {
            mockMvc.perform(post("/api/webhooks/razorpay")
                            .contentType(MediaType.APPLICATION_JSON)
                            .header("X-Razorpay-Signature", bad)
                            .content(RAW))
                    .andExpect(status().isBadRequest());
        }
        verify(creditServiceClient, never()).forwardRazorpayWebhook(any(), any());
    }

    @Test
    void oversizedBody_returns413_evenWithAValidSignature() throws Exception {
        byte[] huge = new byte[RazorpayWebhookProxyController.MAX_WEBHOOK_BYTES + 1];
        mockMvc.perform(post("/api/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", sign(huge, SECRET))
                        .content(huge))
                .andExpect(status().isPayloadTooLarge());
        verify(creditServiceClient, never()).forwardRazorpayWebhook(any(), any());
    }

    @BeforeEach
    void letRequestsThroughTenantInterceptor() throws Exception {
        // The mocked interceptor otherwise answers false and short-circuits before the handler.
        when(tenantInterceptor.preHandle(any(), any(), any())).thenReturn(true);
    }

    @Test
    void forwardsRawBytesAndSignature_withoutAuth_andReturns200() throws Exception {
        mockMvc.perform(post("/api/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", sign(RAW, SECRET))
                        .content(RAW))
                .andExpect(status().isOk());

        verify(creditServiceClient).forwardRazorpayWebhook(aryEq(RAW), eq(sign(RAW, SECRET)));
    }

    @Test
    void missingSignatureHeader_returns400_andNothingForwarded() throws Exception {
        mockMvc.perform(post("/api/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(RAW))
                .andExpect(status().isBadRequest());

        verify(creditServiceClient, never()).forwardRazorpayWebhook(any(), any());
    }

    @Test
    void upstreamError_isForwardedWithItsStatus() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED, "bad signature"))
                .when(creditServiceClient).forwardRazorpayWebhook(any(), any());

        mockMvc.perform(post("/api/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", sign(RAW, SECRET))
                        .content(RAW))
                .andExpect(status().isUnauthorized());
    }
}
