package com.pranicdoc.cph.common.security;

import jakarta.servlet.DispatcherType;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthenticatedAuthorizationManager;
import org.springframework.security.authorization.AuthorityAuthorizationManager;
import org.springframework.security.authorization.AuthorizationManagers;
import com.pranicdoc.cph.common.ratelimit.RateLimitFilter;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Optional;

/**
 * Spring Security configuration.
 * Stateless JWT + HttpOnly cookie auth + CORS with credentials.
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    @Value("${app.base.url:}")
    private String appBaseUrl;

    @Value("${app.cors.extra-origins:}")
    private List<String> extraOrigins;

    private final JwtAuthFilter jwtAuthFilter;
    // Optional: RateLimitFilter is conditionally absent when app.ratelimit.enabled=false
    // (see RateLimitConfig/RateLimitFilter — local dev has no Redis instance).
    private final Optional<RateLimitFilter> rateLimitFilter;
    private final OAuth2AuthenticationSuccessHandler authenticationSuccessHandler;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
                .authorizeHttpRequests(auth -> auth
                        // The async dispatch that ends a long-lived response (the events SSE stream)
                        // runs without the JWT filter; its original request was already authorized.
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        // Public endpoints
                        .requestMatchers(
                                "/api/v1/auth/login",
                                "/api/v1/auth/refresh",
                                "/api/v1/auth/logout",
                                "/api/v1/auth/init-session",
                                "/api/v1/auth/init-feedback-session",
                                "/api/v1/auth/accept-invite",
                                "/api/v1/auth/signup",
                                "/api/v1/auth/forgot-password",
                                "/api/v1/auth/reset-password",
                                // No /register mapping exists anymore (D-10) — permitAll here only
                                // lets the request reach the dispatcher's NoHandlerFoundException ->
                                // 404 handler instead of the auth filter's 401, so unauthenticated
                                // callers see the same literal 404 as authenticated ones (ROADMAP SC-4).
                                "/api/v1/auth/register"
                        ).permitAll()
                        .requestMatchers("/api/v1/bootstrap").permitAll()
                        .requestMatchers("/api/v1/health").permitAll()
                        .requestMatchers("/api/v1/webhooks/whatsapp").permitAll()
                        // Razorpay calls this unauthenticated; the signature is verified in creditService.
                        .requestMatchers("/api/webhooks/razorpay").permitAll()
                        // /api/v1/internal/** never reaches this chain — see InternalApiSecurityConfig.
                        .requestMatchers("/swagger-ui/**", "/v3/api-docs/**").permitAll()
                        // Health stays open: the container healthcheck and the deploy checks call it. Its
                        // details are for super admins only (management.endpoint.health.roles).
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        // Metrics and any other actuator endpoint: in-network callers only (Prometheus
                        // scrapes cph:9918 directly); nothing that came through nginx or the tunnel.
                        .requestMatchers("/actuator/**").access(ProxiedRequests.insideTheNetworkOnly())
                        // The one exception to the super-admin rule below: reading the healer accounts, which
                        // HealerController opens to a role with ACCOUNTS:READ (the Tell healers workflow's user).
                        .requestMatchers(HttpMethod.GET, "/api/v1/healers").access(AuthorizationManagers.allOf(
                                AuthenticatedAuthorizationManager.authenticated(),
                                AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole("PATIENT"))))
                        // The admin app is for the super admin only (SUPADM), whatever a role grants: every
                        // admin API, the healer-account and legal-document screens' APIs, and the master-data
                        // operations that change everyone's data at once (wipe, bulk import, "unlock shared
                        // entries"). Healers keep the rest of /api/v1/masterdata for their own rows. Listed
                        // before the rules below so it is matched first.
                        .requestMatchers(
                                "/api/admin", "/api/admin/**",
                                "/api/v1/admin", "/api/v1/admin/**",
                                "/api/v1/healers", "/api/v1/healers/**",
                                "/api/v1/consents/types", "/api/v1/consents/types/**",
                                "/api/v1/masterdata/wipe",
                                "/api/v1/masterdata/protocols/import",
                                "/api/v1/masterdata/protocols/import-jobs",
                                "/api/v1/masterdata/protocols/import-jobs/**",
                                "/api/v1/masterdata/*/elevation"
                        ).hasRole("SUPADM")
                        // CR-01 (2026-09-02 ruling): the patient self-service case surface is
                        // caller-class-restricted here, at the filter chain, because JwtAuthFilter
                        // grants ROLE_PATIENT for both SELF_REG and PATIENT_CASE tokens (JwtService
                        // lines 72 and 93) while every healer token carries a non-PATIENT role.
                        // @rbacAuthz cannot express this: a SELF_REG token's healerId is the OWNING
                        // healer's, so @rbacAuthz.hasPermission would resolve a patient request
                        // against the wrong principal's grants. This is the control that stops the
                        // CaseController route split from being a bypass of the new
                        // CASE:UPDATE / CASE:READ gates.
                        .requestMatchers("/api/v1/cases/self-service", "/api/v1/cases/self-service/**").hasRole("PATIENT")
                        // A SELF_REG patient link's subject is the owning healer, so without this
                        // rule the link could read and change that healer's profile. Signed-in callers only:
                        // not().hasRole alone admits anonymous ones.
                        .requestMatchers("/api/v1/auth/profile").access(AuthorizationManagers.allOf(
                                AuthenticatedAuthorizationManager.authenticated(),
                                AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole("PATIENT"))))
                        // Same reason: a SELF_REG link (role PATIENT, subject = the owning healer) would
                        // otherwise resolve that healer's CASE:UPDATE / CASE:REVIEW grants on every review
                        // route and receive their review events. allOf(authenticated) too, since
                        // not().hasRole alone admits anonymous callers.
                        // /api/v1/events/** is the SSE stream. review-preferences is the healer's own
                        // auto-submit opt-in, which a patient link must not be able to change.
                        // /api/v1/admin/reviews is the super admin's list of every review.
                        .requestMatchers("/api/v1/reviews/**", "/api/v1/events/**",
                                "/api/v1/auth/me/review-preferences",
                                "/api/v1/admin/reviews", "/api/v1/admin/reviews/**").access(AuthorizationManagers.allOf(
                                AuthenticatedAuthorizationManager.authenticated(),
                                AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole("PATIENT"))))
                        // All other requests require authentication
                        // A patient link carries the owning healer's id, so it must never reach a healer route: these are
                        // the only others it needs besides /cases/self-service above.
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/patients/self-register",
                                "/api/v1/cases",
                                "/api/v1/sessions/*/feedback/symptoms",
                                "/api/v1/sessions/*/feedback/qualitative",
                                "/api/v1/auth/clear-patient-session").authenticated()
                        .anyRequest().access(AuthorizationManagers.allOf(
                                AuthenticatedAuthorizationManager.authenticated(),
                                AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole("PATIENT"))))
                )
                .oauth2Login(oauth -> oauth.successHandler(authenticationSuccessHandler))
                .exceptionHandling(ex -> ex.authenticationEntryPoint(unauthorizedEntryPoint()))
                // jwtAuthFilter's position must be registered with Spring Security's internal
                // FilterComparator BEFORE it can be used as a reference point for another
                // custom filter below — registering rateLimitFilter's addFilterBefore call
                // first (referencing JwtAuthFilter.class before that class has a known
                // position) throws "The Filter class ... does not have a registered order".
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        // RateLimitFilter runs FIRST (before jwtAuthFilter) — these are pre-auth
        // public endpoints (INFRA-02, D-12); no token exists yet to authenticate.
        // Skipped entirely when app.ratelimit.enabled=false (no Redis available).
        rateLimitFilter.ifPresent(filter -> http.addFilterBefore(filter, JwtAuthFilter.class));

        return http.build();
    }

    @Bean
    public AuthenticationEntryPoint unauthorizedEntryPoint() {
        return (request, response, authException) ->
                response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Unauthorized");
    }

    /**
     * CORS configuration — allowCredentials=true is CRUCIAL for cookie-based auth.
     * The browser won't send/receive cookies without this.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        // The app's own address, plus any listed for one environment only (localdev lists the dev servers).
        var origins = new java.util.ArrayList<String>();
        if (appBaseUrl != null && !appBaseUrl.isBlank()) {
            origins.add(appBaseUrl);
        }
        extraOrigins.stream().filter(origin -> !origin.isBlank()).forEach(origins::add);
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true); // 🔑 Crucial for HttpOnly cookies

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
