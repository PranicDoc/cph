package com.pranicdoc.cph.common.tenant;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.audit.AuditLog;
import com.pranicdoc.cph.common.audit.AuditLogRepository;
import com.pranicdoc.cph.common.audit.AuditLogWriter;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.http.StorageObjectReader;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.model.PdfJobEntity;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Real requests through the real security filters and permission check: nobody reaches another healer's records, by
 * a healer login or by a patient link. Every healer is granted every permission here, so only ownership and the
 * caller class stand in the way.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class TenantIsolationHttpTest {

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
    @Autowired private PdfJobRepository pdfJobs;
    @Autowired private RegistrationLinkRepository registrationLinks;
    @Autowired private AuditLogWriter auditLogWriter;
    @Autowired private AuditLogRepository auditLog;

    private UUID owner;
    private UUID stranger;
    private UUID patientId;
    private UUID caseId;
    private UUID sessionId;
    private String surname;
    private String pdfKey;
    private String labKey;

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any())).thenReturn(true);
        when(healerCacheService.isActive(any())).thenReturn(true);
        when(storageObjectReader.read(any())).thenReturn("%PDF-secret".getBytes());
        owner = healer("Owner");
        stranger = healer("Stranger");
        surname = "Zed" + UUID.randomUUID().toString().substring(0, 8);
        TenantContext.set(owner);
        try {
            Patient patient = patients.saveAndFlush(Patient.create(patientRequest("Asha", surname), owner));
            patientId = patient.getId();
            HealingCase healingCase = HealingCase.create(patientId, owner, Declaration.builder().patientConsent(true)
                    .healerDeclaration(true).patientSignature("Asha " + surname).healerSignature("H")
                    .signedAt(Instant.now()).build());
            healingCase.setStatus(CaseStatus.ACTIVE);
            healingCase = cases.saveAndFlush(healingCase);
            caseId = healingCase.getId();
            labKey = "lab-findings/" + caseId + "/report.pdf";
            healingCase.setLabFindings("[\"" + labKey + "\"]");
            healingCase = cases.saveAndFlush(healingCase);
            HealingSession session = HealingSession.builder().healingCase(healingCase).sessionNumber(1)
                    .sessionDate(LocalDate.now()).build();
            session.setHealerId(owner);
            sessionId = sessions.saveAndFlush(session).getId();
            pdfKey = "pdfs/" + UUID.randomUUID() + ".pdf";
            pdfJobs.saveAndFlush(PdfJobEntity.builder().jobId(UUID.randomUUID().toString()).healingCaseId(caseId)
                    .healingCaseData("{}").status(com.pranicdoc.cph.common.enums.JobStatus.COMPLETED).fileUrl(pdfKey)
                    .build());
        } finally {
            TenantContext.clear();
        }
    }

    private static PatientCreateRequest patientRequest(String first, String last) {
        return new PatientCreateRequest(first, last, null, null, null, null, "9876543210", null, null, null, null,
                null, null, null);
    }

    private UUID healer(String name) {
        return healers.saveAndFlush(Healer.builder().fullName(name).email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
    }

    private Cookie healerLogin(UUID healerId) {
        return new Cookie("accessToken", jwtService.generateAccessToken(healerId, "HEALER"));
    }

    private Cookie registrationLink(UUID healerId) {
        return new Cookie("selfRegToken",
                jwtService.generateSelfRegToken(healerId.toString(), UUID.randomUUID().toString()));
    }

    private record Answer(int status, String body) {
    }

    private Answer send(Cookie who, HttpMethod method, String url, String json) throws Exception {
        var request = MockMvcRequestBuilders.request(method, url).cookie(who);
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        var response = mockMvc.perform(request).andReturn().getResponse();
        return new Answer(response.getStatus(), response.getContentAsString());
    }

    private Answer get(Cookie who, String url) throws Exception {
        return send(who, HttpMethod.GET, url, null);
    }

    /** Every read that names one of the owner's records. */
    private List<String> recordReads() {
        return List.of(
                "/api/v1/patients/" + patientId,
                "/api/v1/cases/" + caseId,
                "/api/v1/cases/patient/" + patientId,
                "/api/v1/cases/" + caseId + "/summary",
                "/api/v1/cases/" + caseId + "/feedback",
                "/api/v1/cases/" + caseId + "/protocol-understanding",
                "/api/v1/cases/" + caseId + "/protocol-understanding/prefill",
                "/api/v1/cases/" + caseId + "/protocol-understanding/usual-picks",
                "/api/v1/cases/symptoms?caseId=" + caseId,
                "/api/v1/sessions/" + sessionId,
                "/api/v1/sessions/case/" + caseId,
                "/api/v1/sessions/" + caseId + "/chakras",
                "/api/v1/cases/download?stream=true&fileUrl=" + pdfKey,
                "/api/v1/cases/download?stream=true&fileUrl=" + labKey);
    }

    private record Write(HttpMethod method, String url, String json) {
    }

    private List<Write> recordWrites() {
        return List.of(
                new Write(HttpMethod.POST, "/api/v1/cases/" + caseId + "/symptoms", "{\"symptomName\":\"x\"}"),
                new Write(HttpMethod.POST, "/api/v1/cases/" + caseId + "/medications", "{\"medicationName\":\"x\"}"),
                new Write(HttpMethod.POST, "/api/v1/cases/" + caseId + "/unlock", null),
                new Write(HttpMethod.POST, "/api/v1/cases/generate-pdf?healingCaseId=" + caseId, null),
                new Write(HttpMethod.PATCH, "/api/v1/sessions/" + sessionId + "/complete", null),
                new Write(HttpMethod.POST, "/api/v1/sessions/" + sessionId + "/scans",
                        "{\"scanType\":\"PRE\",\"readings\":[]}"),
                new Write(HttpMethod.POST, "/api/v1/sessions/" + sessionId + "/protocol", "[]"),
                new Write(HttpMethod.POST, "/api/v1/sessions/" + caseId + "/feedback/qualitative",
                        "{\"feedbackType\":\"INTERIM\",\"feedbackText\":\"x\"}"),
                new Write(HttpMethod.POST, "/api/v1/cases",
                        "{\"patientId\":\"" + patientId + "\",\"declaration\":{\"patientConsent\":true,"
                                + "\"healerDeclaration\":true,\"patientSignature\":\"Asha " + surname + "\"}}"),
                new Write(HttpMethod.DELETE, "/api/v1/sessions/" + sessionId, null),
                new Write(HttpMethod.DELETE, "/api/v1/cases/" + caseId, null));
    }

    @Test
    void theOwnerStillReadsTheirOwnRecords() throws Exception {
        List<String> refused = new ArrayList<>();
        for (String url : recordReads()) {
            Answer answer = get(healerLogin(owner), url);
            if (answer.status() != 200) {
                refused.add(url + " -> " + answer.status());
            }
        }
        assertThat(refused).isEmpty();
        assertThat(get(healerLogin(owner), "/api/v1/patients/search?query=" + surname).body()).contains(surname);
    }

    @Test
    void openingAPatientOrACase_isRecordedWithWhoAndFromWhere() throws Exception {
        for (String url : List.of("/api/v1/patients/" + patientId, "/api/v1/cases/" + caseId)) {
            mockMvc.perform(MockMvcRequestBuilders.get(url).cookie(healerLogin(owner))
                    .header("X-Forwarded-For", "1.1.1.1, 203.0.113.7")).andReturn();
        }

        assertThat(auditLogWriter.awaitIdle(Duration.ofSeconds(10))).isTrue();
        assertThat(auditLog.findAll())
                .filteredOn(row -> patientId.equals(row.getEntityId()) || caseId.equals(row.getEntityId()))
                .filteredOn(row -> row.getAction().startsWith("VIEW_"))
                .allSatisfy(row -> {
                    assertThat(row.getHealerId()).isEqualTo(owner);
                    assertThat(row.getIpAddress()).isEqualTo("203.0.113.7");
                })
                .extracting(AuditLog::getAction).containsExactlyInAnyOrder("VIEW_PATIENT", "VIEW_CASE");
    }

    @Test
    void anotherHealerReadsNothing() throws Exception {
        List<String> open = new ArrayList<>();
        for (String url : recordReads()) {
            Answer answer = get(healerLogin(stranger), url);
            if (answer.status() != 404 && answer.status() != 403) {
                open.add(url + " -> " + answer.status());
            }
        }
        Answer search = get(healerLogin(stranger), "/api/v1/patients/search?query=" + surname);
        if (search.body().contains(surname)) {
            open.add("search");
        }
        assertThat(open).isEmpty();
    }

    @Test
    void anotherHealerChangesNothing() throws Exception {
        List<String> open = new ArrayList<>();
        for (Write write : recordWrites()) {
            Answer answer = send(healerLogin(stranger), write.method(), write.url(), write.json());
            if (answer.status() != 404 && answer.status() != 403) {
                open.add(write.method() + " " + write.url() + " -> " + answer.status());
            }
        }
        assertThat(open).isEmpty();
        assertThat(cases.findById(caseId)).isPresent();
        assertThat(sessions.findById(sessionId)).isPresent();
    }

    @Test
    void aPatientLinkOpensNoHealerRoute() throws Exception {
        List<String> urls = new ArrayList<>(recordReads());
        urls.add("/api/v1/patients/search?query=" + surname);
        urls.add("/api/v1/patients?status=ACTIVE");
        urls.add("/api/v1/cases/pdfs");
        urls.add("/api/v1/dashboard/summary");
        // Payment routes added with auto-renew and coupons.
        urls.add("/api/credits/subscriptions/current");
        urls.add("/api/admin/credit/coupons");
        List<Write> writes = new ArrayList<>(recordWrites());
        String buyer = "{\"packageId\":\"" + UUID.randomUUID() + "\",\"ownerType\":\"HEALER\",\"ownerId\":\""
                + owner + "\"}";
        writes.add(new Write(HttpMethod.POST, "/api/credits/purchase", buyer));
        writes.add(new Write(HttpMethod.POST, "/api/credits/purchase/orders", buyer));
        writes.add(new Write(HttpMethod.POST, "/api/credits/coupons/quote",
                "{\"code\":\"X\",\"packageId\":\"" + UUID.randomUUID() + "\"}"));
        writes.add(new Write(HttpMethod.POST, "/api/credits/subscriptions",
                "{\"packageId\":\"" + UUID.randomUUID() + "\",\"billingCycle\":\"YEARLY\"}"));
        writes.add(new Write(HttpMethod.POST, "/api/credits/subscriptions/cancel", "{}"));
        List<String> open = new ArrayList<>();
        // Even a link of the healer who owns the records.
        for (String url : urls) {
            Answer answer = get(registrationLink(owner), url);
            if (answer.status() != 403) {
                open.add(url + " -> " + answer.status());
            }
        }
        for (Write write : writes) {
            Answer answer = send(registrationLink(owner), write.method(), write.url(), write.json());
            if (answer.status() != 403 && answer.status() != 404) {
                open.add(write.method() + " " + write.url() + " -> " + answer.status());
            }
        }
        assertThat(open).isEmpty();
        assertThat(cases.findById(caseId)).isPresent();
    }

    @Test
    void aPatientCanStillRegisterThroughTheirLink() throws Exception {
        // A link the patient has opened (IN_PROGRESS): registering needs one.
        RegistrationLink inProgress = registrationLinks.findById(newLink(owner)).orElseThrow();
        inProgress.setStatus(RegistrationLink.Status.IN_PROGRESS);
        registrationLinks.saveAndFlush(inProgress);
        Cookie link = new Cookie("selfRegToken", jwtService.generateSelfRegToken(owner.toString(), inProgress.getUuid()));
        String last = "New" + UUID.randomUUID().toString().substring(0, 8);
        Answer registered = send(link, HttpMethod.POST, "/api/v1/patients/self-register",
                "{\"firstName\":\"Ravi\",\"lastName\":\"" + last + "\",\"contact\":\"9876543210\"}");
        assertThat(registered.status()).as(registered.body()).isEqualTo(200);
        String id = registered.body().replaceFirst(".*?\"id\":\"([^\"]+)\".*", "$1");

        Answer opened = send(link, HttpMethod.POST, "/api/v1/cases",
                "{\"patientId\":\"" + id + "\",\"declaration\":{\"patientConsent\":true,\"healerDeclaration\":true,"
                        + "\"patientSignature\":\"Ravi " + last + "\"}}");

        assertThat(opened.status()).as(opened.body()).isEqualTo(201);
    }

    @Test
    void aFeedbackLinkReachesOnlyItsOwnCase() throws Exception {
        Cookie own = new Cookie("selfRegToken", jwtService.generateFeedbackSessionToken(owner.toString(), caseId));
        Cookie other = new Cookie("selfRegToken",
                jwtService.generateFeedbackSessionToken(owner.toString(), UUID.randomUUID()));
        String url = "/api/v1/sessions/" + caseId + "/feedback/qualitative";
        String json = "{\"feedbackType\":\"INTERIM\",\"feedbackText\":\"better\"}";

        assertThat(send(other, HttpMethod.POST, url, json).status()).isIn(403, 404);
        assertThat(get(own, "/api/v1/cases/self-service/symptoms?caseId=" + caseId).status()).isEqualTo(200);
        Answer sent = send(own, HttpMethod.POST, url, json);
        assertThat(sent.status()).as(sent.body()).isEqualTo(201);
    }

    @Test
    void aFileKeyFromAnotherCaseCannotBeAttached() throws Exception {
        TenantContext.set(stranger);
        UUID theirs;
        try {
            Patient patient = patients.saveAndFlush(Patient.create(patientRequest("Mina", "Das"), stranger));
            HealingCase healingCase = HealingCase.create(patient.getId(), stranger, Declaration.builder()
                    .patientConsent(true).healerDeclaration(true).patientSignature("Mina Das").healerSignature("S")
                    .signedAt(Instant.now()).build());
            healingCase.setStatus(CaseStatus.ACTIVE);
            theirs = cases.saveAndFlush(healingCase).getId();
        } finally {
            TenantContext.clear();
        }
        var data = new org.springframework.mock.web.MockMultipartFile("data", "", MediaType.APPLICATION_JSON_VALUE,
                ("{\"healingCaseId\":\"" + theirs + "\",\"labFindings\":[\"" + labKey + "\"],"
                        + "\"healingDetails\":{\"protocolName\":\"Headache\",\"bookReference\":\"\",\"detailedProtocol\":\"notes\","
                        + "\"treatmentSteps\":[]},"
                        + "\"chiefComplaints\":[{\"problem\":\"headache\",\"durationValue\":3,\"durationUnit\":\"DAYS\"}],"
                        + "\"complementaryTreatments\":false,\"infectiousIllness\":false}").getBytes());

        var response = mockMvc.perform(MockMvcRequestBuilders.multipart(HttpMethod.PATCH, "/api/v1/cases")
                .file(data).cookie(healerLogin(stranger))).andReturn().getResponse();

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(400);
        assertThat(cases.findById(theirs).orElseThrow().getLabFindings()).isNull();
    }

    private String newLink(UUID healerId) {
        RegistrationLink link = new RegistrationLink();
        link.setUuid(UUID.randomUUID().toString());
        link.setStatus(RegistrationLink.Status.ACTIVE);
        link.setExpiresAt(Instant.now().plusSeconds(3600));
        link.setHealerId(healerId);
        return registrationLinks.saveAndFlush(link).getUuid();
    }

    /** Opens the link as a patient would and returns the healer the session was given, or null when refused. */
    private UUID openLink(String uuid, UUID named) throws Exception {
        String body = "{\"uuid\":\"" + uuid + "\"" + (named == null ? "" : ",\"healerId\":\"" + named + "\"") + "}";
        var response = mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/init-session")
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
        Cookie session = response.getCookie("accessToken");
        if (response.getStatus() != 200) {
            assertThat(session).as("a refused link gets no session").isNull();
            return null;
        }
        return jwtService.extractHealerId(session.getValue());
    }

    @Test
    void aLinkGivesTheSessionToTheHealerWhoMadeIt() throws Exception {
        assertThat(openLink(newLink(owner), owner)).isEqualTo(owner);
        assertThat(openLink(newLink(owner), null)).isEqualTo(owner);
    }

    @Test
    void aLinkCannotBeUsedToReachAnotherHealer() throws Exception {
        String uuid = newLink(owner);

        assertThat(openLink(uuid, stranger)).isNull();
        assertThat(openLink(uuid, owner)).as("the refusal does not spend the link").isEqualTo(owner);
    }

    @Test
    void aLinkMadeBeforeTheHealerWasRecordedStillWorksFromItsAddress() throws Exception {
        assertThat(openLink(newLink(null), owner)).isEqualTo(owner);
        assertThat(openLink(newLink(null), null)).isNull();
    }

    @Test
    void aHealerGeneratesALinkThatRemembersThem() throws Exception {
        Answer made = send(healerLogin(owner), HttpMethod.GET, "/api/v1/patients/generate-link", null);
        assertThat(made.status()).as(made.body()).isEqualTo(200);
        String uuid = made.body().replaceFirst(".*/self-register/[^/]+/([^\"]+)\".*", "$1");

        assertThat(registrationLinks.findById(uuid).orElseThrow().getHealerId()).isEqualTo(owner);
    }
}
