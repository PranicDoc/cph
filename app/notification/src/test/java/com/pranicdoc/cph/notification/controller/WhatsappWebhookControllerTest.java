package com.pranicdoc.cph.notification.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(OutputCaptureExtension.class)
class WhatsappWebhookControllerTest {

    private static final String PATH = "/api/v1/webhooks/whatsapp";
    private static final String SECRET = "app-secret-for-tests";
    private static final String PHONE = "919876543210";
    private static final String BODY = "{\"entry\":[{\"changes\":[{\"field\":\"messages\",\"value\":{\"messages\":"
            + "[{\"from\":\"" + PHONE + "\",\"id\":\"wamid.1\",\"type\":\"text\",\"text\":{\"body\":\"hi\"}}],"
            + "\"statuses\":[{\"id\":\"wamid.2\",\"status\":\"failed\",\"recipient_id\":\"" + PHONE + "\"}]}}]}]}";

    private static MockMvc mvc(String appSecret, String verifyToken) {
        WhatsappWebhookController controller = new WhatsappWebhookController(new ObjectMapper());
        ReflectionTestUtils.setField(controller, "appSecret", appSecret);
        ReflectionTestUtils.setField(controller, "verifyToken", verifyToken);
        return MockMvcBuilders.standaloneSetup(controller).build();
    }

    private static String sign(String body) throws Exception {
        Mac hmac = Mac.getInstance("HmacSHA256");
        hmac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return "sha256=" + HexFormat.of().formatHex(hmac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void anEventIsRefusedWhenNoAppSecretIsConfigured() throws Exception {
        for (String unset : new String[] {"", "placeholder-app-secret", null}) {
            mvc(unset, "verify-me").perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY)
                            .header("X-Hub-Signature-256", "sha256=00"))
                    .andExpect(status().isUnauthorized());
        }
    }

    @Test
    void aSignedEventIsAcceptedAndAnUnsignedOneIsNot() throws Exception {
        MockMvc mvc = mvc(SECRET, "verify-me");

        mvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY)
                .header("X-Hub-Signature-256", sign(BODY))).andExpect(status().isOk());
        mvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY)
                .header("X-Hub-Signature-256", sign(BODY + " "))).andExpect(status().isUnauthorized());
    }

    @Test
    void noPhoneNumberIsLogged(CapturedOutput output) throws Exception {
        mvc(SECRET, "verify-me").perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY)
                .header("X-Hub-Signature-256", sign(BODY))).andExpect(status().isOk());

        assertThat(output.getAll()).contains("wamid.1").doesNotContain(PHONE);
    }

    @Test
    void registrationIsConfirmedOnlyWithTheConfiguredToken() throws Exception {
        mvc(SECRET, "verify-me").perform(get(PATH).param("hub.mode", "subscribe")
                .param("hub.verify_token", "verify-me").param("hub.challenge", "42")).andExpect(status().isOk());
        mvc(SECRET, "verify-me").perform(get(PATH).param("hub.mode", "subscribe")
                .param("hub.verify_token", "wrong").param("hub.challenge", "42")).andExpect(status().isForbidden());
        // A blank or placeholder token is not a configured one.
        for (String unset : new String[] {"", "placeholder-verify-token"}) {
            mvc(SECRET, unset).perform(get(PATH).param("hub.mode", "subscribe")
                    .param("hub.verify_token", unset).param("hub.challenge", "42")).andExpect(status().isForbidden());
        }
    }
}
