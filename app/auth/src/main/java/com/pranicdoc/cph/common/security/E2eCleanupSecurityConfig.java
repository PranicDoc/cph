package com.pranicdoc.cph.common.security;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * Filter chain for /api/v1/internal/e2e/**, ordered before {@link InternalApiSecurityConfig}'s, so the
 * internal API key never opens these paths: {@link E2eCleanupAuthFilter} is the only way in.
 */
@Configuration
public class E2eCleanupSecurityConfig {

    @Bean
    @Order(0)
    public SecurityFilterChain e2eCleanupFilterChain(HttpSecurity http, JwtService jwtService,
                                                     HealerCacheService healers,
                                                     @Value("${app.e2e.test-healer-id:}") String testHealerId)
            throws Exception {
        http
                .securityMatcher("/api/v1/internal/e2e/**")
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().hasRole("E2E_CLEANUP"))
                .addFilterBefore(new E2eCleanupAuthFilter(jwtService, healers, testHealerId),
                        UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }
}
