package com.pranicdoc.cph.common.security;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The only way into {@code /api/v1/internal/e2e/**}, for one configured test healer:
 * <ul>
 *   <li>{@code POST /token} with that healer's own sign-in cookie</li>
 *   <li>{@code DELETE /patients/{idOrCode}} with a cleanup token as a bearer</li>
 * </ul>
 * Everything else, and everything when no test healer is configured, gets an empty 404, so neither the
 * endpoints nor a patient are confirmed. Deliberately not a Spring bean: Boot would register it for every
 * request.
 */
@Slf4j
public class E2eCleanupAuthFilter extends OncePerRequestFilter {

    static final String ROLE = "ROLE_E2E_CLEANUP";
    private static final String TOKEN_PATH = "/api/v1/internal/e2e/token";
    private static final Pattern DELETE_PATH = Pattern.compile("/api/v1/internal/e2e/patients/[^/]+");
    private static final String BEARER = "Bearer ";

    private final JwtService jwtService;
    private final HealerCacheService healers;
    private final UUID testHealerId;

    public E2eCleanupAuthFilter(JwtService jwtService, HealerCacheService healers, String testHealerId) {
        this.jwtService = jwtService;
        this.healers = healers;
        this.testHealerId = TestHealerId.parse(testHealerId);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!admits(request)) {
            // Not sendError: the body must stay empty.
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                testHealerId.toString(), null, List.of(new SimpleGrantedAuthority(ROLE))));
        chain.doFilter(request, response);
    }

    private boolean admits(HttpServletRequest request) {
        if (testHealerId == null) {
            return false;
        }
        String path = request.getRequestURI().substring(request.getContextPath().length());
        try {
            if ("POST".equals(request.getMethod()) && TOKEN_PATH.equals(path)) {
                return isTestHealerSignIn(request);
            }
            return "DELETE".equals(request.getMethod()) && DELETE_PATH.matcher(path).matches()
                    && isCleanupToken(request.getHeader("Authorization"));
        } catch (JwtException | IllegalArgumentException e) {
            log.debug("E2E cleanup credential rejected: {}", e.getClass().getSimpleName());
            return false;
        }
    }

    /** The same checks {@link JwtAuthFilter} makes of a healer's session. */
    private boolean isTestHealerSignIn(HttpServletRequest request) {
        String token = JwtAuthFilter.extractTokenFromCookie(request, "accessToken");
        if (token == null) {
            return false;
        }
        Claims claims = jwtService.parseToken(token);
        return "ACCESS".equals(claims.get("type", String.class))
                && testHealerId.toString().equals(claims.getSubject())
                && healers.isActive(testHealerId)
                && !JwtService.issuedBeforeCredentialsChange(claims, healers.credentialsChangedAt(testHealerId));
    }

    private boolean isCleanupToken(String authorization) {
        if (authorization == null || !authorization.startsWith(BEARER)) {
            return false;
        }
        Claims claims = jwtService.parseToken(authorization.substring(BEARER.length()));
        return JwtService.E2E_CLEANUP_TYPE.equals(claims.get("type", String.class))
                && testHealerId.toString().equals(claims.getSubject());
    }
}
