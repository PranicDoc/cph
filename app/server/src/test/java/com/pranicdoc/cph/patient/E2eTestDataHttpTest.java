package com.pranicdoc.cph.patient;

import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.rbac.service.RolePermissionLookupService;
import com.pranicdoc.cph.support.TestRedisConfig;
import com.pranicdoc.storage.service.StorageService;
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
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * The end-to-end cleanup through the real security filters and real SQL: a registered test patient is erased by
 * id or patient code, everyone else's stays, and every refusal looks like a path that does not exist.
 */
// Plain H2, as the purge tests use: in PostgreSQL mode H2 cannot create the _aud tables the purge deletes from.
@SpringBootTest(properties = {
        "app.e2e.test-healer-id=" + E2eTestDataHttpTest.TEST_HEALER,
        "spring.datasource.url=jdbc:h2:mem:e2etestdata;DB_CLOSE_DELAY=-1"})
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
@DirtiesContext // its own database and property: no other class can reuse the context, so free it
class E2eTestDataHttpTest {

    static final String TEST_HEALER = "0e2e0e2e-0000-4000-8000-000000000001";

    private static final List<String> RUN_TABLES = List.of(
            "patient_medical_history", "healing_case", "declaration", "case_medical_snapshot");

    @MockitoBean private RolePermissionLookupService permissions;
    @MockitoBean private HealerCacheService healerCacheService;
    @MockitoBean private StorageService storageService;

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;
    @Autowired private JdbcTemplate jdbc;

    private final UUID testHealer = UUID.fromString(TEST_HEALER);
    private UUID otherHealer;

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any())).thenReturn(true);
        when(healerCacheService.isActive(any())).thenReturn(true);
        // The trash column comes from Flyway; Hibernate maps none of it, so add it to the H2 schema.
        jdbc.execute("ALTER TABLE patient ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE");
        jdbc.execute("CREATE TABLE IF NOT EXISTS pdf_job_aud (id UUID NOT NULL)");
        jdbc.execute("CREATE TABLE IF NOT EXISTS pdf_job (id UUID PRIMARY KEY, healing_case_id UUID,"
                + " file_url VARCHAR(500))");
        healer(testHealer);
        otherHealer = UUID.randomUUID();
        healer(otherHealer);
    }

    @Test
    void theRunsPatientAndEveryRecordOfTheirsIsErased_byId() throws Exception {
        UUID patient = register(testHealer, "Patient-111-1");
        UUID caseId = jdbc.queryForObject("SELECT id FROM healing_case WHERE patient_id = ?", UUID.class, patient);
        UUID kept = register(testHealer, "Patient-110-1");
        assertThat(count("declaration", "healing_case_id", caseId)).isEqualTo(1);
        assertThat(count("case_medical_snapshot", "healing_case_id", caseId)).isEqualTo(1);

        MockHttpServletResponse deleted = delete(patient.toString(), token());

        assertThat(deleted.getStatus()).isEqualTo(204);
        assertThat(count("patient", "id", patient)).isZero();
        assertThat(count("patient_medical_history", "patient_id", patient)).isZero();
        for (String table : RUN_TABLES.subList(2, 4)) {
            assertThat(count(table, "healing_case_id", caseId)).as(table).isZero();
        }
        assertThat(count("healing_case", "id", caseId)).isZero();
        assertThat(count("patient", "id", kept)).as("an earlier run's patient stays").isEqualTo(1);
    }

    @Test
    void theOwnerDeletesAKeptPatientByPatientCode() throws Exception {
        UUID patient = register(testHealer, "Patient-222-1");

        assertThat(delete(codeOf(patient), token()).getStatus()).isEqualTo(204);

        assertThat(count("patient", "id", patient)).isZero();
    }

    @Test
    void anotherHealersPatientAndARealLookingNameAreRefused_byIdAndByCode() throws Exception {
        UUID otherHealers = register(otherHealer, "Patient-333-1");
        UUID ownButReal = register(testHealer, "Kumar");
        String token = token();

        for (UUID patient : List.of(otherHealers, ownButReal)) {
            assertNotFound(delete(patient.toString(), token));
            assertNotFound(delete(codeOf(patient), token));
            assertThat(count("patient", "id", patient)).isEqualTo(1);
            assertThat(count("healing_case", "patient_id", patient)).isEqualTo(1);
        }
    }

    @Test
    void onlyTheTestHealerGetsAToken_andOnlyATokenOpensTheDelete() throws Exception {
        UUID patient = register(testHealer, "Patient-444-1");

        assertNotFound(send(post("/token")));
        assertNotFound(send(post("/token").cookie(signIn(otherHealer))));
        assertNotFound(send(delete(patient.toString())));
        assertNotFound(send(delete(patient.toString()).cookie(signIn(testHealer))));
        assertNotFound(send(delete(patient.toString()).header("Authorization",
                "Bearer " + jwtService.generateAccessToken(testHealer, "HEALER"))));
        assertThat(count("patient", "id", patient)).isEqualTo(1);
    }

    @Test
    void aCleanupTokenOpensNothingElse() throws Exception {
        Cookie asCookie = new Cookie("accessToken", token());

        assertThat(send(MockMvcRequestBuilders.get("/api/v1/patients").cookie(asCookie)).getStatus()).isEqualTo(401);
        assertThat(send(MockMvcRequestBuilders.get("/api/v1/patients")
                .header("Authorization", "Bearer " + asCookie.getValue())).getStatus()).isEqualTo(401);
    }

    @Test
    void neitherEndpointIsInTheApiDocumentation() throws Exception {
        MockHttpServletResponse docs = send(MockMvcRequestBuilders.get("/v3/api-docs"));

        assertThat(docs.getStatus()).isEqualTo(200);
        assertThat(docs.getContentAsString()).contains("/api/v1/patients/register").doesNotContain("e2e");
    }

    // ─── helpers ──────────────────────────────────────────────────────────────

    private void healer(UUID id) {
        jdbc.update("MERGE INTO healer (id, created_at, updated_at, is_deleted, version, full_name, email,"
                + " auth_provider, role, active, ui_version, auto_submit_for_review, release_emails, name_change_count) KEY (id)"
                + " VALUES (?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, FALSE, 0, 'H', ?, 'LOCAL', 'HEALER', TRUE,"
                + " 'CLASSIC', FALSE, TRUE, 0)", id, id + "@example.com");
    }

    private Cookie signIn(UUID healer) {
        return new Cookie("accessToken", jwtService.generateAccessToken(healer, "HEALER"));
    }

    private UUID register(UUID healer, String lastName) throws Exception {
        String json = "{\"patient\":{\"firstName\":\"E2E\",\"lastName\":\"" + lastName + "\","
                + "\"contact\":\"+910000000000\",\"medicalHistory\":{}},\"declaration\":{\"patientConsent\":true,"
                + "\"healerDeclaration\":true,\"patientSignature\":\"E2E " + lastName + "\"}}";
        MockHttpServletResponse response = send(MockMvcRequestBuilders.post("/api/v1/patients/register")
                .cookie(signIn(healer)).contentType(MediaType.APPLICATION_JSON).content(json));
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        return UUID.fromString(response.getContentAsString().replaceFirst(".*\"patientId\":\"([^\"]+)\".*", "$1"));
    }

    private String token() throws Exception {
        MockHttpServletResponse response = send(post("/token").cookie(signIn(testHealer)));
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(response.getContentAsString()).contains("\"expiresInSeconds\":300");
        return response.getContentAsString().replaceFirst(".*\"token\":\"([^\"]+)\".*", "$1");
    }

    private static MockHttpServletRequestBuilder post(String path) {
        return MockMvcRequestBuilders.request(HttpMethod.POST, "/api/v1/internal/e2e" + path);
    }

    private static MockHttpServletRequestBuilder delete(String idOrCode) {
        return MockMvcRequestBuilders.request(HttpMethod.DELETE, "/api/v1/internal/e2e/patients/{p}", idOrCode);
    }

    private MockHttpServletResponse delete(String idOrCode, String token) throws Exception {
        return send(delete(idOrCode).header("Authorization", "Bearer " + token));
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(request).andReturn().getResponse();
    }

    private static void assertNotFound(MockHttpServletResponse response) throws Exception {
        assertThat(response.getStatus()).isEqualTo(404);
        assertThat(response.getContentAsString()).isEmpty();
    }

    private String codeOf(UUID patient) {
        return jdbc.queryForObject("SELECT patient_code FROM patient WHERE id = ?", String.class, patient);
    }

    private int count(String table, String column, UUID value) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE " + column + " = ?", Integer.class, value);
    }
}
