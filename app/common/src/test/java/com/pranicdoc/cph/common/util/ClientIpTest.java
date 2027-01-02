package com.pranicdoc.cph.common.util;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClientIpTest {

    private static String of(String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("172.18.0.2"); // nginx, inside the container network
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        return ClientIp.of(request);
    }

    @Test
    void theVisitorNotOurProxy() {
        assertEquals("203.0.113.7", of("203.0.113.7"));
    }

    @Test
    void onlyTheEntryOurProxyAddedIsTrusted() {
        assertEquals("203.0.113.7", of("1.1.1.1, 203.0.113.7"));
    }

    @Test
    void withoutAUsableHeader_theConnectionsOwnAddress() {
        for (String header : new String[]{null, "", "  ", "1.1.1.1, "}) {
            assertEquals("172.18.0.2", of(header));
        }
    }
}
