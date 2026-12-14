package com.pranicdoc.cph.common.security;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The only way into /api/v1/internal/e2e/**; every refusal is an empty 404, like a path that does not exist. */
class E2eCleanupAuthFilterTest {

    private static final String SECRET =
            "fk6JC1uv+OE7IbpytRxWetyFg2WO38y2gM5uOeKsXuvfn6aMeKBlP7Dh0tJL2D0cYtUzIPAak6jtin2i/c+RMQ==";
    private static final String TOKEN_PATH = "/api/v1/internal/e2e/token";
    private static final String DELETE_PATH = "/api/v1/internal/e2e/patients/PT-ABC234";

    private final JwtService jwt = new JwtService(SECRET, 3_600_000, 7_200_000);
    private final HealerCacheService healers = mock(HealerCacheService.class);
    private final UUID testHealer = UUID.randomUUID();

    @BeforeEach
    void activeHealer() {
        when(healers.isActive(any())).thenReturn(true);
    }

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    // ─── token request: the test healer's own sign-in cookie ──────────────────

    @Test
    void tokenRequest_admitsTheTestHealersSignIn() throws Exception {
        assertAdmitted(withSignIn("POST", TOKEN_PATH, jwt.generateAccessToken(testHealer, "HEALER")));
    }

    @Test
    void tokenRequest_refusesAnotherHealer() throws Exception {
        assertRefused(withSignIn("POST", TOKEN_PATH, jwt.generateAccessToken(UUID.randomUUID(), "SUPADM")));
    }

    @Test
    void tokenRequest_refusesAnInactiveTestHealer() throws Exception {
        when(healers.isActive(testHealer)).thenReturn(false);

        assertRefused(withSignIn("POST", TOKEN_PATH, jwt.generateAccessToken(testHealer, "HEALER")));
    }

    @Test
    void tokenRequest_refusesASignInFromBeforeThePasswordChanged() throws Exception {
        String signIn = jwt.generateAccessToken(testHealer, "HEALER");
        when(healers.credentialsChangedAt(testHealer)).thenReturn(Instant.now().getEpochSecond() + 60);

        assertRefused(withSignIn("POST", TOKEN_PATH, signIn));
    }

    @Test
    void tokenRequest_refusesNoCookie_andTokensThatAreNotASignIn() throws Exception {
        assertRefused(request("POST", TOKEN_PATH));
        assertRefused(withSignIn("POST", TOKEN_PATH, jwt.generateRefreshToken(testHealer, "HEALER")));
        assertRefused(withSignIn("POST", TOKEN_PATH, jwt.generateSelfRegToken(testHealer.toString())));
        assertRefused(withSignIn("POST", TOKEN_PATH, "not-a-jwt"));
    }

    // ─── delete: a cleanup token, as a bearer ─────────────────────────────────

    @Test
    void delete_admitsTheTestHealersCleanupToken() throws Exception {
        assertAdmitted(withBearer(jwt.generateE2eCleanupToken(testHealer, Duration.ofMinutes(5))));
    }

    @Test
    void delete_refusesExpiredAlteredAndOtherSubjectTokens() throws Exception {
        String valid = jwt.generateE2eCleanupToken(testHealer, Duration.ofMinutes(5));

        assertRefused(withBearer(jwt.generateE2eCleanupToken(testHealer, Duration.ofSeconds(-1))));
        assertRefused(withBearer(valid.substring(0, valid.length() - 4) + "AAAA"));
        assertRefused(withBearer(jwt.generateE2eCleanupToken(UUID.randomUUID(), Duration.ofMinutes(5))));
    }

    @Test
    void delete_refusesEveryOtherKindOfCredential() throws Exception {
        assertRefused(request("DELETE", DELETE_PATH));
        assertRefused(withBearer(jwt.generateAccessToken(testHealer, "HEALER")));
        assertRefused(withBearer(jwt.generateRefreshToken(testHealer, "HEALER")));
        assertRefused(withBearer(jwt.generatePatientCaseToken(testHealer, UUID.randomUUID(), testHealer)));
        assertRefused(withSignIn("DELETE", DELETE_PATH, jwt.generateAccessToken(testHealer, "HEALER")));

        MockHttpServletRequest internalKey = request("DELETE", DELETE_PATH);
        internalKey.addHeader(InternalApiKeyFilter.HEADER, "the-internal-key");
        assertRefused(internalKey);
    }

    @Test
    void withNoTestHealerConfigured_everythingIsRefused() throws Exception {
        for (String unset : new String[]{"", "  ", "not-a-uuid"}) {
            assertRefused(unset, withSignIn("POST", TOKEN_PATH, jwt.generateAccessToken(testHealer, "HEALER")));
            assertRefused(unset, withBearer(jwt.generateE2eCleanupToken(testHealer, Duration.ofMinutes(5))));
        }
    }

    @Test
    void anyOtherMethodOrPathUnderTheE2ePrefixIsRefused() throws Exception {
        String token = jwt.generateE2eCleanupToken(testHealer, Duration.ofMinutes(5));
        for (String[] call : new String[][]{{"GET", DELETE_PATH}, {"DELETE", "/api/v1/internal/e2e/patients"},
                {"DELETE", DELETE_PATH + "/cases"}, {"GET", TOKEN_PATH}}) {
            MockHttpServletRequest request = request(call[0], call[1]);
            request.addHeader("Authorization", "Bearer " + token);
            assertRefused(request);
        }
    }

    // ─── the token itself ─────────────────────────────────────────────────────

    @Test
    void theCleanupTokenCarriesItsTypeSubjectAndLifetime() {
        var claims = jwt.parseToken(jwt.generateE2eCleanupToken(testHealer, Duration.ofMinutes(5)));

        assertThat(claims.get("type", String.class)).isEqualTo("E2E_CLEANUP");
        assertThat(claims.getSubject()).isEqualTo(testHealer.toString());
        assertThat(claims.getExpiration().getTime() - claims.getIssuedAt().getTime()).isEqualTo(300_000);
    }

    // ─── helpers ──────────────────────────────────────────────────────────────

    private void assertAdmitted(MockHttpServletRequest request) throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        new E2eCleanupAuthFilter(jwt, healers, testHealer.toString()).doFilter(request, response, chain);

        verify(chain, times(1)).doFilter(any(), any());
        assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities())
                .extracting(Object::toString).containsExactly("ROLE_E2E_CLEANUP");
        SecurityContextHolder.clearContext();
    }

    private void assertRefused(MockHttpServletRequest request) throws Exception {
        assertRefused(testHealer.toString(), request);
    }

    private void assertRefused(String configured, MockHttpServletRequest request) throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        new E2eCleanupAuthFilter(jwt, healers, configured).doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(404);
        assertThat(response.getContentAsString()).isEmpty();
        assertThat(response.getErrorMessage()).isNull();
        verify(chain, never()).doFilter(any(), any());
    }

    private static MockHttpServletRequest request(String method, String path) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, "/cph" + path);
        request.setContextPath("/cph");
        return request;
    }

    private static MockHttpServletRequest withSignIn(String method, String path, String token) {
        MockHttpServletRequest request = request(method, path);
        request.setCookies(new Cookie("accessToken", token));
        return request;
    }

    private static MockHttpServletRequest withBearer(String token) {
        MockHttpServletRequest request = request("DELETE", DELETE_PATH);
        request.addHeader("Authorization", "Bearer " + token);
        return request;
    }
}
