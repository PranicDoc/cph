package com.pranicdoc.cph.auth.service;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.impl.AuthService;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.security.CookieUtil;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.RevokedRefreshTokens;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Logout ends the refresh token on the server, and refresh refuses a token that a logout ended. */
class AuthServiceLogoutTest {

    private final JwtService jwtService = new JwtService(
            Base64.getEncoder().encodeToString(new byte[64]), 3_600_000L, 604_800_000L);
    private HealerRepository healerRepository;
    private CookieUtil cookieUtil;
    private RevokedRefreshTokens revoked;
    private AuthService authService;

    private final UUID healerId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        healerRepository = mock(HealerRepository.class);
        cookieUtil = mock(CookieUtil.class);
        revoked = mock(RevokedRefreshTokens.class);
        authService = new AuthService(healerRepository, null, jwtService, cookieUtil, null, null, null, null,
                null, null, null, null, null, revoked);
    }

    private MockHttpServletRequest withRefreshCookie(String token) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("refreshToken", token));
        return request;
    }

    @Test
    void logout_revokesThisRefreshTokenUntilItWouldExpire_andClearsCookies() {
        String refresh = jwtService.generateRefreshToken(healerId, "HEALER");
        Claims claims = jwtService.parseToken(refresh);
        MockHttpServletResponse response = new MockHttpServletResponse();

        authService.logout(withRefreshCookie(refresh), response);

        ArgumentCaptor<Instant> until = ArgumentCaptor.forClass(Instant.class);
        verify(revoked).revoke(org.mockito.ArgumentMatchers.eq(claims.getId()), until.capture());
        assertThat(claims.getId()).isNotBlank();
        assertThat(until.getValue()).isAfter(Instant.now().plus(Duration.ofDays(6)));
        verify(cookieUtil).clearAuthCookies(response);
    }

    @Test
    void logout_withoutACookieOrWithAnAccessToken_onlyClearsCookies() {
        MockHttpServletResponse response = new MockHttpServletResponse();

        authService.logout(new MockHttpServletRequest(), response);
        authService.logout(withRefreshCookie(jwtService.generateAccessToken(healerId, "HEALER")), response);
        authService.logout(withRefreshCookie("not-a-token"), response);

        verify(revoked, never()).revoke(anyString(), any());
        verify(cookieUtil, org.mockito.Mockito.times(3)).clearAuthCookies(response);
    }

    @Test
    void refresh_refusesARevokedToken() {
        String refresh = jwtService.generateRefreshToken(healerId, "HEALER");
        when(revoked.isRevoked(jwtService.parseToken(refresh).getId())).thenReturn(true);

        assertThatThrownBy(() -> authService.refresh(withRefreshCookie(refresh), new MockHttpServletResponse()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid or expired refresh token");
        verify(cookieUtil, never()).setAuthCookies(any(), anyString(), anyString());
    }

    @Test
    void refresh_stillWorksForATokenNoLogoutEnded() {
        Healer healer = Healer.builder().role(Role.HEALER).active(true).build();
        healer.setId(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        String refresh = jwtService.generateRefreshToken(healerId, "HEALER");
        MockHttpServletResponse response = new MockHttpServletResponse();

        authService.refresh(withRefreshCookie(refresh), response);

        verify(cookieUtil).setAuthCookies(any(), anyString(), anyString());
    }
}
