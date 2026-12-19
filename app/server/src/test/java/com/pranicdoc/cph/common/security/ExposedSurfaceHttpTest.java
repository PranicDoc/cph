package com.pranicdoc.cph.common.security;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.masterdata.service.ProtocolImportJobService;
import com.pranicdoc.cph.rbac.service.RolePermissionLookupService;
import com.pranicdoc.cph.support.TestRedisConfig;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The surface reachable from outside, through the real security filters and with prod's forwarded-header handling:
 * cross-site writes, the actuator, and the WhatsApp webhook without its secret.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureObservability(tracing = false)
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.base.url=" + ExposedSurfaceHttpTest.APP_ORIGIN,
        "server.forward-headers-strategy=framework",
        "app.whatsapp.app-secret="})
class ExposedSurfaceHttpTest {

    static final String APP_ORIGIN = "https://app.healingark.example";

    @MockitoBean private RolePermissionLookupService permissions;
    @MockitoBean private HealerCacheService healerCacheService;
    @MockitoBean private ProtocolImportJobService importJobs;

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;
    @Autowired private HealerRepository healers;

    private UUID healer;

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any())).thenReturn(true);
        when(healerCacheService.isActive(any())).thenReturn(true);
        healer = healers.saveAndFlush(Healer.builder().fullName("H").email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
    }

    private Cookie login(UUID id, String role) {
        return new Cookie("accessToken", jwtService.generateAccessToken(id, role));
    }

    private MockHttpServletResponse importFrom(String origin) throws Exception {
        // Bulk import is SUPADM-only, so the caller signs in as the super admin.
        var request = MockMvcRequestBuilders.multipart("/api/v1/masterdata/protocols/import")
                .file(new MockMultipartFile("file", "p.csv", "text/csv", "name\nx".getBytes()))
                .cookie(login(healer, "SUPADM"));
        if (origin != null) {
            request.header("Origin", origin);
        }
        return mockMvc.perform(request).andReturn().getResponse();
    }

    @Test
    void aMultipartPostFromAnotherSiteIsRefusedEvenWithAValidLogin() throws Exception {
        assertThat(importFrom("https://evil.example").getStatus()).isEqualTo(403);
        assertThat(importFrom("null").getStatus()).isEqualTo(403);
        verify(importJobs, never()).submitImport(any());

        assertThat(importFrom(APP_ORIGIN).getStatus()).isEqualTo(202);
        assertThat(importFrom(null).getStatus()).isEqualTo(202);
        verify(importJobs, times(2)).submitImport(any());
    }

    @Test
    void localDevelopmentOriginsAreNotTrustedOutsideLocalDevelopment() throws Exception {
        for (String local : new String[] {"http://localhost:3000", "http://localhost:3001", "http://localhost:5173"}) {
            assertThat(importFrom(local).getStatus()).as(local).isEqualTo(403);
        }
    }

    private MockHttpServletResponse actuator(String path, String header, String value) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.get(path);
        if (header != null) {
            request.header(header, value);
        }
        return mockMvc.perform(request).andReturn().getResponse();
    }

    @Test
    void metricsAreServedInsideTheNetworkOnly() throws Exception {
        // Prometheus scrapes cph:9918 directly, with no proxy header.
        assertThat(actuator("/actuator/prometheus", null, null).getStatus()).isEqualTo(200);
        // nginx adds X-Real-IP and X-Forwarded-For; the Cloudflare tunnel adds CF-Connecting-IP.
        for (String header : new String[] {"X-Forwarded-For", "X-Real-IP", "CF-Connecting-IP", "Forwarded"}) {
            String value = header.equals("Forwarded") ? "for=203.0.113.9" : "203.0.113.9";
            assertThat(actuator("/actuator/prometheus", header, value).getStatus()).as(header).isIn(401, 403);
            assertThat(actuator("/actuator/env", header, value).getStatus()).as(header).isIn(401, 403, 404);
        }
        // Spoofing a local address in the header does not help.
        assertThat(actuator("/actuator/prometheus", "X-Forwarded-For", "127.0.0.1").getStatus()).isIn(401, 403);
    }

    @Test
    void healthStaysReachableButShowsNoDetailsToTheOutside() throws Exception {
        for (String header : new String[] {null, "X-Forwarded-For", "CF-Connecting-IP"}) {
            MockHttpServletResponse health = actuator("/actuator/health", header, "203.0.113.9");
            assertThat(health.getStatus()).as(String.valueOf(header)).isIn(200, 503);
            assertThat(health.getContentAsString()).contains("\"status\"").doesNotContain("components");
        }
        MockHttpServletResponse asHealer = mockMvc.perform(MockMvcRequestBuilders.get("/actuator/health")
                .cookie(login(healer, "HEALER"))).andReturn().getResponse();
        assertThat(asHealer.getContentAsString()).doesNotContain("components");
        UUID admin = healers.saveAndFlush(Healer.builder().fullName("A").email(UUID.randomUUID() + "@x.com")
                .role(Role.SUPADM).build()).getId();
        MockHttpServletResponse asAdmin = mockMvc.perform(MockMvcRequestBuilders.get("/actuator/health")
                .cookie(login(admin, "SUPADM"))).andReturn().getResponse();
        assertThat(asAdmin.getContentAsString()).contains("components");
    }

    @Test
    void theWhatsappWebhookRefusesEventsWhenNoAppSecretIsConfigured() throws Exception {
        var response = mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/webhooks/whatsapp")
                .contentType(MediaType.APPLICATION_JSON).content("{\"entry\":[]}")).andReturn().getResponse();

        assertThat(response.getStatus()).isEqualTo(401);
    }
}
