package com.pranicdoc.cph.patient;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.http.StorageObjectReader;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.model.CaseSymptom;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.model.RegistrationLink;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.patient.repository.RegistrationLinkRepository;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * The patient links (registration, health form, feedback) through the real security filters: each link does
 * only the one thing it was sent for, and the normal patient flows keep working.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class PatientLinkHttpTest {

    @MockitoBean private RolePermissionLookupService permissions;
    @MockitoBean private com.pranicdoc.cph.auth.service.HealerCacheService healerCacheService;
    @MockitoBean private StorageService storageService;
    @MockitoBean private StorageObjectReader storageObjectReader;

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;
    @Autowired private HealerRepository healers;
    @Autowired private PatientRepository patients;
    @Autowired private CaseRepository cases;
    @Autowired private SessionRepository sessions;
    @Autowired private com.pranicdoc.cph.healing.repository.CaseSymptomRepository caseSymptoms;
    @Autowired private RegistrationLinkRepository registrationLinks;

    private UUID owner;

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any())).thenReturn(true);
        when(healerCacheService.isActive(any())).thenReturn(true);
        owner = healers.saveAndFlush(Healer.builder().fullName("Owner").email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
    }

    // ─── helpers ──────────────────────────────────────────────────────────────

    private record Answer(int status, String body, Cookie session) {
    }

    private Answer send(Cookie who, HttpMethod method, String url, String json) throws Exception {
        var request = MockMvcRequestBuilders.request(method, url);
        if (who != null) {
            request.cookie(who);
        }
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
        return new Answer(response.getStatus(), response.getContentAsString(), response.getCookie("accessToken"));
    }

    private Answer patch(Cookie who, String url, String json) throws Exception {
        var data = new MockMultipartFile("data", "", MediaType.APPLICATION_JSON_VALUE, json.getBytes());
        MockHttpServletResponse response = mockMvc.perform(MockMvcRequestBuilders.multipart(HttpMethod.PATCH, url)
                .file(data).cookie(who)).andReturn().getResponse();
        return new Answer(response.getStatus(), response.getContentAsString(), null);
    }

    /** A link as the current version makes it (see PatientService.generateLink). */
    private String newLink(Instant expiresAt) {
        return storeLink(expiresAt, true);
    }

    /** A link made by the previous version, already sent when this version is deployed. */
    private String linkFromBeforeTheDeploy(Instant expiresAt) {
        return storeLink(expiresAt, null);
    }

    private String storeLink(Instant expiresAt, Boolean recordsRegistration) {
        RegistrationLink link = new RegistrationLink();
        link.setUuid(UUID.randomUUID().toString());
        link.setStatus(RegistrationLink.Status.ACTIVE);
        link.setExpiresAt(expiresAt);
        link.setHealerId(owner);
        link.setRecordsRegistration(recordsRegistration);
        return registrationLinks.saveAndFlush(link).getUuid();
    }

    /** A link made through the healer's endpoint, as the patient receives it. */
    private String generatedLink() throws Exception {
        Cookie healer = new Cookie("accessToken", jwtService.generateAccessToken(owner, "HEALER"));
        Answer made = send(healer, HttpMethod.GET, "/api/v1/patients/generate-link", null);
        assertThat(made.status()).as(made.body()).isEqualTo(200);
        return made.body().replaceFirst(".*/([0-9a-f-]{36})\".*", "$1");
    }

    /** Opens the link as the patient's browser does and returns the session cookie it is given. */
    private Cookie openLink(String uuid) throws Exception {
        Answer opened = send(null, HttpMethod.POST, "/api/v1/auth/init-session",
                "{\"uuid\":\"" + uuid + "\",\"healerId\":\"" + owner + "\"}");
        assertThat(opened.status()).as(opened.body()).isEqualTo(200);
        return opened.session();
    }

    private static String patientJson(String last) {
        return "{\"firstName\":\"Ravi\",\"lastName\":\"" + last + "\",\"contact\":\"9876543210\"}";
    }

    private static String caseJson(String patientId, String last) {
        return "{\"patientId\":\"" + patientId + "\",\"declaration\":{\"patientConsent\":true,"
                + "\"healerDeclaration\":true,\"patientSignature\":\"Ravi " + last + "\"}}";
    }

    private static String idOf(String body) {
        return body.replaceFirst(".*?\"id\":\"([^\"]+)\".*", "$1");
    }

    private static String healthForm(UUID caseId, boolean withHealingDetails) {
        return "{\"healingCaseId\":\"" + caseId + "\","
                + "\"chiefComplaints\":[{\"problem\":\"headache\",\"durationValue\":3,\"durationUnit\":\"DAYS\"}],"
                + "\"symptoms\":[{\"symptomName\":\"Headache\"}],"
                + (withHealingDetails
                        ? "\"healingDetails\":{\"protocolName\":\"\",\"bookReference\":\"\",\"detailedProtocol\":\"\","
                                + "\"treatmentSteps\":[]},"
                        : "")
                + "\"complementaryTreatments\":false,\"infectiousIllness\":false}";
    }

    private UUID seedCase(UUID patientOwner, CaseStatus status, String symptomName) {
        TenantContext.set(owner);
        try {
            String last = "Zed" + UUID.randomUUID().toString().substring(0, 8);
            Patient patient = patients.saveAndFlush(Patient.create(new PatientCreateRequest("Asha", last, null, null,
                    null, null, "9876543210", null, null, null, null, null, null, null), patientOwner));
            HealingCase healingCase = HealingCase.create(patient.getId(), owner, Declaration.builder()
                    .patientConsent(true).healerDeclaration(true).patientSignature("Asha " + last)
                    .healerSignature("H").signedAt(Instant.now()).build());
            healingCase.setStatus(status);
            if (symptomName != null) {
                healingCase.getSymptoms().add(CaseSymptom.builder().healingCase(healingCase)
                        .symptomName(symptomName).addedDate(LocalDate.now()).resolved(false).build());
            }
            healingCase = cases.saveAndFlush(healingCase);
            HealingSession session = HealingSession.builder().healingCase(healingCase).sessionNumber(1)
                    .sessionDate(LocalDate.now()).build();
            session.setHealerId(owner);
            sessions.saveAndFlush(session);
            return healingCase.getId();
        } finally {
            TenantContext.clear();
        }
    }

    private UUID patientOf(UUID caseId) {
        return cases.findById(caseId).orElseThrow().getPatientId();
    }

    private UUID patientWithoutACase() {
        TenantContext.set(owner);
        try {
            return patients.saveAndFlush(Patient.create(new PatientCreateRequest("Ravi", "Unclaimed", null, null, null,
                    null, "9876543210", null, null, null, null, null, null, null), owner)).getId();
        } finally {
            TenantContext.clear();
        }
    }

    // ─── registration link ───────────────────────────────────────────────────

    @Test
    void aPatientRegistersOpensTheirCaseAndFillsTheHealthForm_evenAfterReopeningTheLink() throws Exception {
        String uuid = newLink(Instant.now().plusSeconds(3600));
        openLink(uuid);
        // The patient closed the page before finishing and opened the link again.
        Cookie link = openLink(uuid);
        String last = "New" + UUID.randomUUID().toString().substring(0, 8);

        Answer registered = send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(last));
        assertThat(registered.status()).as(registered.body()).isEqualTo(200);
        Answer opened = send(link, HttpMethod.POST, "/api/v1/cases", caseJson(idOf(registered.body()), last));
        assertThat(opened.status()).as(opened.body()).isEqualTo(201);
        assertThat(registrationLinks.findById(uuid).orElseThrow().getStatus()).isEqualTo(RegistrationLink.Status.USED);

        UUID caseId = UUID.fromString(idOf(opened.body()));
        Cookie caseSession = opened.session();
        assertThat(send(caseSession, HttpMethod.GET, "/api/v1/cases/self-service?caseId=" + caseId, null).status())
                .isEqualTo(200);
        Answer filled = patch(caseSession, "/api/v1/cases/self-service", healthForm(caseId, true));
        assertThat(filled.status()).as(filled.body()).isEqualTo(200);
    }

    @Test
    void aUsedLinkRegistersNoOneElse() throws Exception {
        Cookie link = openLink(newLink(Instant.now().plusSeconds(3600)));
        String last = "New" + UUID.randomUUID().toString().substring(0, 8);
        Answer registered = send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(last));
        assertThat(send(link, HttpMethod.POST, "/api/v1/cases", caseJson(idOf(registered.body()), last)).status())
                .isEqualTo(201);

        String again = "Again" + UUID.randomUUID().toString().substring(0, 8);
        assertThat(send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(again)).status())
                .isEqualTo(403);
        assertThat(send(link, HttpMethod.POST, "/api/v1/cases", caseJson(patientWithoutACase().toString(), "Unclaimed"))
                .status()).isIn(403, 404);
    }

    @Test
    void aLinkOpensACaseOnlyForThePatientItRegistered() throws Exception {
        Cookie link = openLink(newLink(Instant.now().plusSeconds(3600)));
        String last = "New" + UUID.randomUUID().toString().substring(0, 8);
        Answer registered = send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(last));
        assertThat(registered.status()).as(registered.body()).isEqualTo(200);

        Answer other = send(link, HttpMethod.POST, "/api/v1/cases", caseJson(patientWithoutACase().toString(),
                "Unclaimed"));
        assertThat(other.status()).as(other.body()).isIn(403, 404);

        Answer own = send(link, HttpMethod.POST, "/api/v1/cases", caseJson(idOf(registered.body()), last));
        assertThat(own.status()).as(own.body()).isEqualTo(201);
    }

    @Test
    void aNewLinkWithNoRegistrationOpensNoCase_evenForAPatientAddedAfterItWasMade() throws Exception {
        String uuid = generatedLink();
        Cookie link = openLink(uuid);
        UUID addedLater = patientWithoutACase();

        Answer refused = send(link, HttpMethod.POST, "/api/v1/cases", caseJson(addedLater.toString(), "Unclaimed"));

        assertThat(refused.status()).as(refused.body()).isIn(403, 404);
        assertThat(registrationLinks.findById(uuid).orElseThrow().getStatus())
                .isEqualTo(RegistrationLink.Status.IN_PROGRESS);
    }

    @Test
    void aRetryAfterAFailedCaseCreateOpensTheCaseForTheLatestRegistration() throws Exception {
        String uuid = newLink(Instant.now().plusSeconds(3600));
        Cookie link = openLink(uuid);
        String first = "New" + UUID.randomUUID().toString().substring(0, 8);
        Answer registered = send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(first));
        Answer failed = send(link, HttpMethod.POST, "/api/v1/cases",
                caseJson(idOf(registered.body()), first).replace("Ravi " + first, "Someone Else"));
        assertThat(failed.status()).as(failed.body()).isNotEqualTo(201);
        assertThat(registrationLinks.findById(uuid).orElseThrow().getStatus())
                .isEqualTo(RegistrationLink.Status.IN_PROGRESS);

        // The UI starts again from the first step: it registers again, then opens the case.
        String retry = "Retry" + UUID.randomUUID().toString().substring(0, 8);
        Answer again = send(link, HttpMethod.POST, "/api/v1/patients/self-register", patientJson(retry));
        assertThat(again.status()).as(again.body()).isEqualTo(200);
        Answer opened = send(link, HttpMethod.POST, "/api/v1/cases", caseJson(idOf(again.body()), retry));
        assertThat(opened.status()).as(opened.body()).isEqualTo(201);
    }

    @Test
    void aLinkOpenBeforeRegistrationsWereRecordedOpensACaseOnlyForAPatientAddedSinceItWasSent() throws Exception {
        // Links already open at deploy time carry no registered patient. A patient added since the link was sent
        // (its 48 h lifetime) may still open the first case; an older patient of the healer may not.
        UUID older = patientWithoutACase();
        Cookie sentLater = openLink(linkFromBeforeTheDeploy(Instant.now().plusSeconds(48 * 3600 + 60)));
        Answer refused = send(sentLater, HttpMethod.POST, "/api/v1/cases", caseJson(older.toString(), "Unclaimed"));
        assertThat(refused.status()).as(refused.body()).isIn(403, 404);

        Cookie sentEarlier = openLink(linkFromBeforeTheDeploy(Instant.now().plusSeconds(3600)));
        UUID registeredBeforeDeploy = patientWithoutACase();
        Answer opened = send(sentEarlier, HttpMethod.POST, "/api/v1/cases",
                caseJson(registeredBeforeDeploy.toString(), "Unclaimed"));
        assertThat(opened.status()).as(opened.body()).isEqualTo(201);
    }

    @Test
    void aLinkThatExpiredOrDoesNotExistRegistersNoOne() throws Exception {
        String uuid = newLink(Instant.now().plusSeconds(3600));
        Cookie link = openLink(uuid);
        RegistrationLink stored = registrationLinks.findById(uuid).orElseThrow();
        stored.setExpiresAt(Instant.now().minusSeconds(60));
        registrationLinks.saveAndFlush(stored);
        Cookie unknown = new Cookie("accessToken",
                jwtService.generateSelfRegToken(owner.toString(), UUID.randomUUID().toString()));

        for (Cookie who : new Cookie[]{link, unknown}) {
            assertThat(send(who, HttpMethod.POST, "/api/v1/patients/self-register", patientJson("Late")).status())
                    .isEqualTo(403);
            assertThat(send(who, HttpMethod.POST, "/api/v1/cases", caseJson(patientWithoutACase().toString(),
                    "Unclaimed")).status()).isIn(403, 404);
        }
    }

    @Test
    void aHealthFormOrFeedbackLinkCannotRegisterPatientsOrOpenCases() throws Exception {
        UUID caseId = seedCase(owner, CaseStatus.LOCKED, null);
        Cookie healthForm = new Cookie("accessToken",
                jwtService.generatePatientCaseToken(patientOf(caseId), caseId, owner));
        Cookie feedback = new Cookie("accessToken", jwtService.generateFeedbackSessionToken(owner.toString(), caseId));

        for (Cookie who : new Cookie[]{healthForm, feedback}) {
            assertThat(send(who, HttpMethod.POST, "/api/v1/patients/self-register", patientJson("Extra")).status())
                    .isEqualTo(403);
            assertThat(send(who, HttpMethod.POST, "/api/v1/cases", caseJson(patientWithoutACase().toString(),
                    "Unclaimed")).status()).isIn(403, 404);
        }
    }

    // ─── health form ─────────────────────────────────────────────────────────

    @Test
    void theHealthFormChangesTheCaseOnlyBeforeTheHealerStartsWorkingOnIt() throws Exception {
        for (CaseStatus status : new CaseStatus[]{CaseStatus.LOCKED, CaseStatus.DRAFT}) {
            UUID caseId = seedCase(owner, status, null);
            Cookie form = new Cookie("accessToken", jwtService.generatePatientCaseToken(patientOf(caseId), caseId, owner));
            Answer filled = patch(form, "/api/v1/cases/self-service", healthForm(caseId, true));
            assertThat(filled.status()).as(status + " " + filled.body()).isEqualTo(200);
        }
        for (CaseStatus status : new CaseStatus[]{CaseStatus.ACTIVE, CaseStatus.CLOSED, CaseStatus.CONTINUED}) {
            UUID caseId = seedCase(owner, status, null);
            Cookie form = new Cookie("accessToken", jwtService.generatePatientCaseToken(patientOf(caseId), caseId, owner));
            assertThat(patch(form, "/api/v1/cases/self-service", healthForm(caseId, true)).status())
                    .as(status.name()).isEqualTo(403);
        }
    }

    @Test
    void aHealthFormWithoutHealingDetailsIsSaved() throws Exception {
        UUID caseId = seedCase(owner, CaseStatus.LOCKED, null);
        Cookie form = new Cookie("accessToken", jwtService.generatePatientCaseToken(patientOf(caseId), caseId, owner));

        Answer filled = patch(form, "/api/v1/cases/self-service", healthForm(caseId, false));

        assertThat(filled.status()).as(filled.body()).isEqualTo(200);
    }

    @Test
    void aCaseUpdateWithoutACaseOrProtocolIsABadRequest() throws Exception {
        UUID caseId = seedCase(owner, CaseStatus.ACTIVE, null);
        Cookie healer = new Cookie("accessToken", jwtService.generateAccessToken(owner, "HEALER"));
        String noCase = healthForm(caseId, true).replace("\"healingCaseId\":\"" + caseId + "\",", "");

        Answer missingCase = patch(healer, "/api/v1/cases", noCase);
        Answer missingDetails = patch(healer, "/api/v1/cases", healthForm(caseId, false));

        assertThat(missingCase.status()).as(missingCase.body()).isEqualTo(400);
        assertThat(missingDetails.status()).as(missingDetails.body()).isEqualTo(400);
    }

    // ─── feedback ────────────────────────────────────────────────────────────

    @Test
    void feedbackRatesOnlyTheSymptomsOfItsOwnCase() throws Exception {
        UUID caseId = seedCase(owner, CaseStatus.ACTIVE, "Headache");
        UUID otherCaseId = seedCase(owner, CaseStatus.ACTIVE, "Backache");
        UUID own = caseSymptoms.findIdsByCaseIds(java.util.List.of(caseId)).get(0);
        UUID foreign = caseSymptoms.findIdsByCaseIds(java.util.List.of(otherCaseId)).get(0);
        Cookie feedback = new Cookie("accessToken", jwtService.generateFeedbackSessionToken(owner.toString(), caseId));
        String url = "/api/v1/sessions/" + caseId + "/feedback/symptoms";

        Answer refused = send(feedback, HttpMethod.POST, url, "[{\"caseSymptomId\":\"" + foreign + "\",\"rating\":4}]");
        Answer sent = send(feedback, HttpMethod.POST, url, "[{\"caseSymptomId\":\"" + own + "\",\"rating\":4}]");

        assertThat(refused.status()).as(refused.body()).isEqualTo(400);
        assertThat(sent.status()).as(sent.body()).isEqualTo(201);
    }
}
