package com.pranicdoc.cph.common.util;

import jakarta.servlet.http.HttpServletRequest;
import org.apache.commons.lang3.StringUtils;

/**
 * The caller's address. nginx appends the address it saw as the LAST entry of {@code X-Forwarded-For}, whatever a
 * client prepends, so only that entry is trusted; without the header it is the connection's own address.
 */
public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest request) {
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (StringUtils.isNotBlank(forwardedFor)) {
            String lastHop = forwardedFor.substring(forwardedFor.lastIndexOf(',') + 1).trim();
            if (!lastHop.isEmpty()) {
                return lastHop;
            }
        }
        return request.getRemoteAddr();
    }
}
