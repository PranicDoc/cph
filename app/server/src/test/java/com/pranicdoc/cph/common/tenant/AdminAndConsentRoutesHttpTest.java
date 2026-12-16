package com.pranicdoc.cph.common.tenant;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.consent.model.Consent;
import com.pranicdoc.cph.consent.model.ReadingSession;
import com.pranicdoc.cph.consent.repository.ConsentRepository;
import com.pranicdoc.cph.consent.repository.ReadingSessionRepository;
import com.pranicdoc.cph.rbac.model.Resource;
import com.pranicdoc.cph.rbac.service.RolePermissionLookupService;
import com.pranicdoc.cph.support.TestRedisConfig;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Admin, RBAC, invite, cache, review-admin and consent routes through the real security filters. A healer holds
 * the practitioner grants (no admin resource), as the baseline role does; a patient link and an anonymous caller
 * hold nothing. Only a super admin opens the admin routes; consent rows answer to their own subject only.
 */
@SpringBootTest(properties = "app.bootstrap.token=" + AdminAndConsentRoutesHttpTest.BOOTSTRAP_TOKEN)
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class AdminAndConsentRoutesHttpTest {

    static final String BOOTSTRAP_TOKEN = "routes-test-bootstrap-token";

    /** The admin resources the practitioner baseline role never grants. */
    private static final Set<Resource> ADMIN_RESOURCES = Set.of(Resource.ROLES, Resource.GLOBAL_CONFIG,
            Resource.LEGAL_DOCUMENTS, Resource.ACCOUNTS, Resource.HEALER_REG, Resource.PACKAGES, Resource.CREDIT_ACCOUNTS);

    @MockitoBean private RolePermissionLookupService permissions;
    @MockitoBean private com.pranicdoc.cph.auth.service.HealerCacheService healerCacheService;

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;
    @Autowired private HealerRepository healers;
    @Autowired private ConsentRepository consents;
    @Autowired private ReadingSessionRepository readingSessions;

    private UUID owner;
    private UUID stranger;

    private record Route(HttpMethod method, String url, String body) {
        Route(HttpMethod method, String url) {
            this(method, url, null);
        }
    }

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any()))
                .thenAnswer(invocation -> !ADMIN_RESOURCES.contains(invocation.<Resource>getArgument(1)));
        when(healerCacheService.isActive(any())).thenReturn(true);
        owner = healer("Owner");
        stranger = healer("Stranger");
    }

    private UUID healer(String name) {
        return healers.saveAndFlush(Healer.builder().fullName(name).email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
    }

    private Cookie login(UUID healerId) {
        return new Cookie("accessToken", jwtService.generateAccessToken(healerId, "HEALER"));
    }

    private Cookie superAdmin() {
        return new Cookie("accessToken", jwtService.generateAccessToken(healer("Admin"), "SUPADM"));
    }

    private Cookie patientLink() {
        return new Cookie("selfRegToken",
                jwtService.generateSelfRegToken(owner.toString(), UUID.randomUUID().toString()));
    }

    private int status(Route route, Cookie... cookies) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.request(route.method(), route.url());
        if (route.body() != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(route.body());
        }
        if (cookies.length > 0) {
            request.cookie(cookies);
        }
        return mockMvc.perform(request).andReturn().getResponse().getStatus();
    }

    private List<Route> adminRoutes() {
        String id = UUID.randomUUID().toString();
        return List.of(
                new Route(HttpMethod.GET, "/api/admin/roles"),
                new Route(HttpMethod.GET, "/api/admin/roles/" + id),
                new Route(HttpMethod.DELETE, "/api/admin/roles/" + id),
                new Route(HttpMethod.GET, "/api/admin/roles/catalog"),
                new Route(HttpMethod.GET, "/api/admin/roles/" + id + "/users"),
                new Route(HttpMethod.POST, "/api/admin/roles/" + id + "/users",
                        "{\"userId\":\"" + stranger + "\"}"),
                new Route(HttpMethod.DELETE, "/api/admin/roles/" + id + "/users/" + stranger),
                new Route(HttpMethod.POST, "/api/admin/roles/practitioner/backfill"),
                new Route(HttpMethod.GET, "/api/admin/invites"),
                new Route(HttpMethod.POST, "/api/admin/invites/" + id + "/resend"),
                new Route(HttpMethod.POST, "/api/admin/invites/" + id + "/revoke"),
                new Route(HttpMethod.GET, "/api/v1/healers"),
                new Route(HttpMethod.PATCH, "/api/v1/healers/" + owner + "/active?active=false"),
                new Route(HttpMethod.DELETE, "/api/v1/healers/" + owner),
                new Route(HttpMethod.GET, "/api/v1/admin/cache"),
                new Route(HttpMethod.POST, "/api/v1/admin/cache/refresh"),
                new Route(HttpMethod.GET, "/api/v1/admin/reviews"),
                new Route(HttpMethod.GET, "/api/v1/admin/reviewer-assignments"),
                new Route(HttpMethod.GET, "/api/v1/admin/reviewer-assignments/eligible-reviewers"),
                new Route(HttpMethod.PUT, "/api/v1/admin/reviewer-assignments/" + owner,
                        "{\"reviewerId\":\"" + stranger + "\"}"),
                new Route(HttpMethod.DELETE, "/api/v1/admin/reviewer-assignments/" + owner),
                new Route(HttpMethod.GET, "/api/v1/consents/types"),
                new Route(HttpMethod.PATCH, "/api/v1/consents/types/" + id + "/active?value=false"),
                new Route(HttpMethod.PATCH, "/api/v1/consents/types/" + id + "/mandatory?value=false"),
                new Route(HttpMethod.GET, "/api/admin/credit/coupons"),
                new Route(HttpMethod.DELETE, "/api/admin/credit/coupons/" + id),
                new Route(HttpMethod.POST, "/api/v1/bootstrap/assign-role",
                        "{\"email\":\"nobody@x.com\",\"roleId\":\"" + id + "\"}"));
    }

    @Test
    void adminRoutesRefuseAHealerWithoutAnAdminGrant() throws Exception {
        List<String> opened = new ArrayList<>();
        for (Route route : adminRoutes()) {
            int status = status(route, login(stranger));
            // 404: the case-review routes are absent while the feature is off for the caller.
            if (status != 403 && !(status == 404 && route.url().contains("/admin/review"))) {
                opened.add(route.method() + " " + route.url() + " -> " + status);
            }
        }
        assertThat(opened).isEmpty();
    }

    @Test
    void adminRoutesRefuseAPatientLink() throws Exception {
        List<String> opened = new ArrayList<>();
        for (Route route : adminRoutes()) {
            int status = status(route, patientLink());
            if (status != 401 && status != 403) {
                opened.add(route.method() + " " + route.url() + " -> " + status);
            }
        }
        assertThat(opened).isEmpty();
    }

    @Test
    void adminRoutesRefuseAnAnonymousCaller() throws Exception {
        List<String> opened = new ArrayList<>();
        for (Route route : adminRoutes()) {
            int status = status(route);
            if (status != 401) {
                opened.add(route.method() + " " + route.url() + " -> " + status);
            }
        }
        assertThat(opened).isEmpty();
    }

    @Test
    void superAdminStillOpensTheAdminLists() throws Exception {
        // /api/v1/consents/types is left out: its "key" column does not map on the H2 test database.
        Cookie admin = superAdmin();
        for (String url : List.of("/api/admin/roles", "/api/admin/roles/catalog", "/api/v1/healers",
                "/api/v1/admin/cache")) {
            assertThat(status(new Route(HttpMethod.GET, url), admin)).as(url).isEqualTo(200);
        }
    }

    @Test
    void bootstrapIsClosedWithoutTheTokenAndOnceAnAccountExists() throws Exception {
        String body = "{\"fullName\":\"X\",\"email\":\"" + UUID.randomUUID() + "@x.com\","
                + "\"phone\":\"9999999999\",\"password\":\"Str0ng-Passw0rd!\"}";
        assertThat(status(new Route(HttpMethod.POST, "/api/v1/bootstrap", body))).isEqualTo(404);
        int withToken = mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/bootstrap")
                .header("X-Bootstrap-Token", BOOTSTRAP_TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus();
        assertThat(withToken).isEqualTo(409);
    }

    @Test
    void aConsentIsWithdrawnOnlyByItsSubject() throws Exception {
        Consent consent = consents.saveAndFlush(Consent.builder().subjectType("HEALER").subjectId(owner)
                .consentType("TERMS_OF_SERVICE").policyVersion(1).acceptedAt(Instant.now())
                .acceptedBy(owner).method("CLICKWRAP").build());
        Route withdraw = new Route(HttpMethod.DELETE, "/api/v1/consents/" + consent.getId());

        assertThat(status(withdraw, login(stranger))).isEqualTo(404);
        assertThat(consents.findById(consent.getId()).orElseThrow().getWithdrawnAt()).isNull();
        String history = mockMvc.perform(MockMvcRequestBuilders.get("/api/v1/consents/history")
                .cookie(login(stranger))).andReturn().getResponse().getContentAsString();
        assertThat(history).doesNotContain(consent.getId().toString());

        assertThat(status(withdraw, login(owner))).isEqualTo(200);
    }

    @Test
    void aReadingSessionIsClosedOnlyByItsSubject() throws Exception {
        ReadingSession session = readingSessions.saveAndFlush(ReadingSession.builder().subjectId(owner)
                .consentType("TERMS_OF_SERVICE").policyVersion(1).openedAt(Instant.now()).build());
        Route close = new Route(HttpMethod.PATCH,
                "/api/v1/consents/reading-sessions/" + session.getId() + "/close", "{}");

        assertThat(status(close, login(stranger))).isEqualTo(404);
        assertThat(readingSessions.findById(session.getId()).orElseThrow().getClosedAt()).isNull();

        assertThat(status(close, login(owner))).isEqualTo(200);
    }
}
