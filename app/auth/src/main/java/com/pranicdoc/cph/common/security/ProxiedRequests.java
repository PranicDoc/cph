package com.pranicdoc.cph.common.security;

import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletRequestWrapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

import java.util.List;

/**
 * Tells a request that reached cph through the public entry points (nginx, which sets X-Real-IP and
 * X-Forwarded-For, or the Cloudflare tunnel, which sets CF-Connecting-IP) from one made inside the container
 * network (the Prometheus scrape, the container healthcheck), which carries none of these headers.
 */
final class ProxiedRequests {

    private static final List<String> PROXY_HEADERS =
            List.of("X-Forwarded-For", "X-Real-IP", "CF-Connecting-IP", "Forwarded");

    private ProxiedRequests() {
    }

    /** Allows only requests that did not come through a proxy. */
    static AuthorizationManager<RequestAuthorizationContext> insideTheNetworkOnly() {
        return (authentication, context) -> new AuthorizationDecision(!cameThroughProxy(context.getRequest()));
    }

    /**
     * True when any proxy header is present. With server.forward-headers-strategy=framework the forwarded headers
     * are consumed and hidden by a request wrapper, so every wrapped request is looked at, the original included.
     */
    static boolean cameThroughProxy(HttpServletRequest request) {
        ServletRequest current = request;
        while (current != null) {
            if (current instanceof HttpServletRequest http
                    && PROXY_HEADERS.stream().anyMatch(name -> http.getHeader(name) != null)) {
                return true;
            }
            current = current instanceof ServletRequestWrapper wrapper ? wrapper.getRequest() : null;
        }
        return false;
    }
}
