package com.pranicdoc.cph.common.security;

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
 * Filter chain for /api/v1/internal/release-news, ordered before {@link InternalApiSecurityConfig}'s: the
 * Deploy workflow's key opens this one path and nothing else, and the shared internal key does not open it.
 * With no key configured it answers 404.
 */
@Configuration
public class ReleaseNewsSecurityConfig {

    @Bean
    @Order(0)
    public SecurityFilterChain releaseNewsFilterChain(HttpSecurity http,
                                                      @Value("${app.release-news.key:}") String key) throws Exception {
        http
                .securityMatcher("/api/v1/internal/release-news", "/api/v1/internal/release-news/**")
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().hasRole("INTERNAL"))
                .addFilterBefore(new InternalApiKeyFilter(key), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }
}
