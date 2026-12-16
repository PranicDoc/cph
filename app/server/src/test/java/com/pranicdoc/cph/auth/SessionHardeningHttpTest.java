package com.pranicdoc.cph.auth;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.model.PasswordResetToken;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.repository.PasswordResetTokenRepository;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.http.StorageObjectReader;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.notification.service.NotificationSender;
import com.pranicdoc.cph.support.TestRedisConfig;
import com.pranicdoc.storage.service.StorageService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Sign-in sessions through the real security filters: a password change or reset ends the other sessions of
 * that account, the session that changed the password stays signed in, an ordinary logout ends only its own
 * session, and patient links are not healer sessions.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class SessionHardeningHttpTest {

    private static final String OLD_PASSWORD = "oldPass123";
    private static final String NEW_PASSWORD = "newPass456";

    @MockitoBean private StorageService storageService;
    @MockitoBean private StorageObjectReader storageObjectReader;
    @MockitoBean private NotificationSender notificationSender;

    @Autowired private MockMvc mockMvc;
    @Autowired private HealerRepository healers;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private PasswordResetTokenRepository resetTokens;
    @Autowired private JwtService jwtService;

    private UUID healerId;
    private String email;

    @BeforeEach
    void seed() {
        email = UUID.randomUUID() + "@x.com";
        healerId = healers.saveAndFlush(Healer.builder().fullName("Asha").email(email)
                .passwordHash(passwordEncoder.encode(OLD_PASSWORD)).role(Role.HEALER).build()).getId();
    }

    private record Session(Cookie access, Cookie refresh) {
    }

    private MockHttpServletResponse send(HttpMethod method, String url, String json, Cookie... cookies)
            throws Exception {
        var request = MockMvcRequestBuilders.request(method, url);
        if (cookies.length > 0) {
            request.cookie(cookies);
        }
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return mockMvc.perform(request).andReturn().getResponse();
    }

    /** The auth cookies a response sets, read from its Set-Cookie headers. */
    private static Session cookies(MockHttpServletResponse response) {
        String access = null;
        String refresh = null;
        for (String header : response.getHeaders("Set-Cookie")) {
            String pair = header.split(";", 2)[0];
            String name = pair.substring(0, pair.indexOf('='));
            String value = pair.substring(pair.indexOf('=') + 1);
            if (name.equals("accessToken")) {
                access = value;
            } else if (name.equals("refreshToken")) {
                refresh = value;
            }
        }
        assertThat(access).as("access cookie").isNotBlank();
        assertThat(refresh).as("refresh cookie").isNotBlank();
        return new Session(new Cookie("accessToken", access), new Cookie("refreshToken", refresh));
    }

    private Session login(String password) throws Exception {
        MockHttpServletResponse response = send(HttpMethod.POST, "/api/v1/auth/login",
                "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
        assertThat(response.getStatus()).as("login").isEqualTo(200);
        return cookies(response);
    }

    private int profile(Session session) throws Exception {
        return send(HttpMethod.GET, "/api/v1/auth/profile", null, session.access()).getStatus();
    }

    private int refresh(Session session) throws Exception {
        return send(HttpMethod.POST, "/api/v1/auth/refresh", null, session.refresh()).getStatus();
    }

    /** iat has second granularity: tokens meant to predate a change are issued in an earlier second. */
    private static void nextSecond() throws InterruptedException {
        Thread.sleep(1100);
    }

    @Test
    void theProfileNeedsASignedInHealer() throws Exception {
        assertThat(send(HttpMethod.GET, "/api/v1/auth/profile", null).getStatus()).isEqualTo(401);
        assertThat(send(HttpMethod.PUT, "/api/v1/auth/profile",
                "{\"fullName\":\"X\",\"email\":\"x@x.com\"}").getStatus()).isEqualTo(401);
    }

    @Test
    void aPasswordChangeEndsOtherSessionsAndKeepsTheOneThatChangedIt() throws Exception {
        Session otherDevice = login(OLD_PASSWORD);
        Cookie patientLink = new Cookie("selfRegToken",
                jwtService.generateSelfRegToken(healerId.toString(), UUID.randomUUID().toString()));
        nextSecond();
        Session thisDevice = login(OLD_PASSWORD);

        MockHttpServletResponse changed = send(HttpMethod.POST, "/api/v1/auth/change-password",
                "{\"currentPassword\":\"" + OLD_PASSWORD + "\",\"newPassword\":\"" + NEW_PASSWORD
                        + "\",\"confirmPassword\":\"" + NEW_PASSWORD + "\"}", thisDevice.access());
        assertThat(changed.getStatus()).isEqualTo(200);
        Session renewed = cookies(changed);

        List<String> wrong = new ArrayList<>();
        expect(wrong, "renewed profile", profile(renewed), 200);
        expect(wrong, "renewed refresh", refresh(renewed), 200);
        expect(wrong, "other device profile", profile(otherDevice), 401);
        expect(wrong, "other device refresh", refresh(otherDevice), 400);
        // A patient link is not a healer session: the healer's password does not end it.
        expect(wrong, "patient link", send(HttpMethod.POST, "/api/v1/auth/clear-patient-session", null,
                patientLink).getStatus(), 200);
        assertThat(wrong).isEmpty();
        assertThat(healers.findById(healerId).orElseThrow().getCredentialsChangedAt()).isNotNull();
    }

    @Test
    void anOrdinaryLogoutEndsOnlyItsOwnSession() throws Exception {
        Session phone = login(OLD_PASSWORD);
        Session laptop = login(OLD_PASSWORD);

        assertThat(send(HttpMethod.POST, "/api/v1/auth/logout", null, phone.access(), phone.refresh())
                .getStatus()).isEqualTo(200);

        assertThat(profile(laptop)).isEqualTo(200);
        assertThat(refresh(laptop)).isEqualTo(200);
        assertThat(healers.findById(healerId).orElseThrow().getCredentialsChangedAt()).isNull();
    }

    @Test
    void aPasswordResetEndsEverySession() throws Exception {
        Session before = login(OLD_PASSWORD);
        nextSecond();
        String token = "reset-" + UUID.randomUUID();
        resetTokens.saveAndFlush(PasswordResetToken.builder().healerId(healerId).tokenHash(sha256(token))
                .expiresAt(Instant.now().plus(30, ChronoUnit.MINUTES)).build());

        MockHttpServletResponse reset = send(HttpMethod.POST, "/api/v1/auth/reset-password",
                "{\"token\":\"" + token + "\",\"newPassword\":\"" + NEW_PASSWORD + "\",\"confirmPassword\":\""
                        + NEW_PASSWORD + "\"}");
        assertThat(reset.getStatus()).isEqualTo(200);

        List<String> wrong = new ArrayList<>();
        expect(wrong, "old profile", profile(before), 401);
        expect(wrong, "old refresh", refresh(before), 400);
        expect(wrong, "new login profile", profile(login(NEW_PASSWORD)), 200);
        assertThat(wrong).isEmpty();
    }

    @Test
    void theSignInEmailChangesOnlyWithTheCurrentPassword() throws Exception {
        Session session = login(OLD_PASSWORD);
        String newEmail = UUID.randomUUID() + "@x.com";

        assertThat(send(HttpMethod.PUT, "/api/v1/auth/profile",
                "{\"fullName\":\"Asha\",\"email\":\"" + newEmail + "\"}", session.access()).getStatus())
                .isEqualTo(400);
        assertThat(send(HttpMethod.PUT, "/api/v1/auth/profile",
                "{\"fullName\":\"Asha\",\"email\":\"" + newEmail + "\",\"currentPassword\":\"wrong-one\"}",
                session.access()).getStatus()).isEqualTo(400);
        assertThat(healers.findById(healerId).orElseThrow().getEmail()).isEqualTo(email);

        assertThat(send(HttpMethod.PUT, "/api/v1/auth/profile",
                "{\"fullName\":\"Asha\",\"email\":\"" + newEmail + "\",\"currentPassword\":\"" + OLD_PASSWORD + "\"}",
                session.access()).getStatus()).isEqualTo(200);
        assertThat(healers.findById(healerId).orElseThrow().getEmail()).isEqualTo(newEmail);
    }

    @Test
    void healersWhoNeverChangedTheirPasswordStaySignedIn() throws Exception {
        Session session = login(OLD_PASSWORD);

        assertThat(profile(session)).isEqualTo(200);
        assertThat(refresh(session)).isEqualTo(200);
    }

    private static void expect(List<String> wrong, String what, int actual, int expected) {
        if (actual != expected) {
            wrong.add(what + ": " + actual + " (expected " + expected + ")");
        }
    }

    private static String sha256(String token) throws Exception {
        return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    }
}
