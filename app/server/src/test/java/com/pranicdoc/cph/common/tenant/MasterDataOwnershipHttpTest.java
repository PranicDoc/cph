package com.pranicdoc.cph.common.tenant;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.ColorUsageType;
import com.pranicdoc.cph.common.enums.ProtocolType;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealerProtocolUnderstanding;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.HealerProtocolUnderstandingRepository;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.masterdata.model.PranaColorCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolChakra;
import com.pranicdoc.cph.masterdata.model.ProtocolChakraColor;
import com.pranicdoc.cph.masterdata.model.ProtocolColorMapping;
import com.pranicdoc.cph.masterdata.repository.ChakraCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.PranaColorCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraColorRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolColorMappingRepository;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.rbac.model.Operation;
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Master data through the real security filters: shared (system) rows are readable by every healer, a healer's own
 * rows only by that healer and a super admin. Healers hold every grantable permission here (ADMIN is not grantable
 * on master data), so only ownership stands in the way.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class MasterDataOwnershipHttpTest {

    private static final String BASE = "/api/v1/masterdata";

    @MockitoBean private RolePermissionLookupService permissions;
    @MockitoBean private com.pranicdoc.cph.auth.service.HealerCacheService healerCacheService;

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;
    @Autowired private HealerRepository healers;
    @Autowired private ChakraCatalogRepository chakras;
    @Autowired private PranaColorCatalogRepository colors;
    @Autowired private ProtocolCatalogRepository protocols;
    @Autowired private ProtocolColorMappingRepository mappings;
    @Autowired private ProtocolChakraRepository protocolChakras;
    @Autowired private ProtocolChakraColorRepository protocolChakraColors;
    @Autowired private PatientRepository patients;
    @Autowired private CaseRepository cases;
    @Autowired private HealerProtocolUnderstandingRepository understandings;

    private UUID owner;
    private UUID stranger;
    private String tag;
    private ChakraCatalog ownChakra;
    private PranaColorCatalog ownColor;
    private ProtocolCatalog ownProtocol;
    private ProtocolColorMapping ownMapping;
    private ChakraCatalog systemChakra;
    private PranaColorCatalog systemColor;
    private ProtocolCatalog systemProtocol;

    @BeforeEach
    void seed() {
        when(permissions.hasPermission(any(), any(), any()))
                .thenAnswer(invocation -> invocation.getArgument(2) != Operation.ADMIN);
        when(healerCacheService.isActive(any())).thenReturn(true);
        owner = healer("Owner");
        stranger = healer("Stranger");
        tag = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        ownChakra = chakra("OWN", owner);
        ownColor = color("OWN", owner);
        ownProtocol = protocol("OWN", owner);
        ownMapping = mappings.saveAndFlush(ProtocolColorMapping.builder().protocolName("MAP-" + tag)
                .colorId(ownColor.getId()).usageType(ColorUsageType.CLEANSING).healerId(owner).build());
        systemChakra = chakra("SYS", null);
        systemColor = color("SYS", null);
        systemProtocol = protocol("SYS", null);
    }

    private ChakraCatalog chakra(String kind, UUID healerId) {
        return chakras.saveAndFlush(ChakraCatalog.builder().code(kind + "C" + tag).name(kind + "-CHAKRA-" + tag)
                .healerId(healerId).build());
    }

    private PranaColorCatalog color(String kind, UUID healerId) {
        return colors.saveAndFlush(PranaColorCatalog.builder().code(kind + "P" + tag).name(kind + "-COLOR-" + tag)
                .category(ColorUsageType.CLEANSING).healerId(healerId).build());
    }

    private ProtocolCatalog protocol(String kind, UUID healerId) {
        return protocols.saveAndFlush(ProtocolCatalog.builder().name(kind + "-PROTOCOL-" + tag).sourceBook("Book")
                .pageNumber(1).protocolType(ProtocolType.PROTOCOL).healerId(healerId).build());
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

    private record Write(HttpMethod method, String url, String json) {
    }

    private List<Write> updates(String chakraName, UUID chakraId, UUID colorId, UUID protocolId) {
        return List.of(
                new Write(HttpMethod.PUT, BASE + "/chakras/" + chakraId,
                        "{\"name\":\"" + chakraName + "\",\"code\":\"X\"}"),
                new Write(HttpMethod.PUT, BASE + "/colors/" + colorId,
                        "{\"name\":\"" + chakraName + "\",\"code\":\"U" + tag + "\",\"colorHex\":\"#000000\","
                                + "\"category\":\"CLEANSING\",\"properties\":[\"calm\"]}"),
                new Write(HttpMethod.PUT, BASE + "/protocols/" + protocolId,
                        "{\"name\":\"" + chakraName + "\",\"sourceBook\":\"Book\",\"pageNumber\":1,"
                                + "\"protocolType\":\"PROTOCOL\"}"));
    }

    private List<Write> ownRowWrites(String name) {
        List<Write> writes = new ArrayList<>(updates(name, ownChakra.getId(), ownColor.getId(), ownProtocol.getId()));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/protocol-mappings/" + ownMapping.getId(), null));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/chakras/" + ownChakra.getId(), null));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/colors/" + ownColor.getId(), null));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/protocols/" + ownProtocol.getId(), null));
        return writes;
    }

    private List<String> ownRowReads() {
        return List.of(
                BASE + "/chakras/" + ownChakra.getId(),
                BASE + "/chakras/code/" + ownChakra.getCode(),
                BASE + "/colors/" + ownColor.getId(),
                BASE + "/colors/code/" + ownColor.getCode(),
                BASE + "/protocols/" + ownProtocol.getId());
    }

    /** Each list with the marker of the owner's row and of the shared row it may hold (none for mappings). */
    private record Listing(String url, String own, String system) {
    }

    private List<Listing> listings() {
        return List.of(
                new Listing(BASE + "/chakras", ownChakra.getName(), systemChakra.getName()),
                new Listing(BASE + "/colors", ownColor.getName(), systemColor.getName()),
                new Listing(BASE + "/protocol-mappings", ownMapping.getProtocolName(), null),
                new Listing(BASE + "/protocols", ownProtocol.getName(), systemProtocol.getName()),
                new Listing(BASE + "/protocols?type=PROTOCOL", ownProtocol.getName(), systemProtocol.getName()),
                new Listing(BASE + "/protocols/page?q=" + tag, ownProtocol.getName(), systemProtocol.getName()));
    }

    private static String naming(String url, UUID healerId) {
        return url + (url.contains("?") ? "&" : "?") + "healerId=" + healerId;
    }

    @Test
    void anotherHealerChangesNoPrivateRow() throws Exception {
        List<String> open = new ArrayList<>();
        for (Write write : ownRowWrites("TAKEN-" + tag)) {
            Answer answer = send(login(stranger), write.method(), write.url(), write.json());
            if (answer.status() != 404) {
                open.add(write.method() + " " + write.url() + " -> " + answer.status());
            }
        }
        assertThat(open).isEmpty();
        assertThat(chakras.findById(ownChakra.getId()).orElseThrow().getName()).isEqualTo(ownChakra.getName());
        assertThat(colors.findById(ownColor.getId())).isPresent();
        assertThat(protocols.findById(ownProtocol.getId()).orElseThrow().getName()).isEqualTo(ownProtocol.getName());
        assertThat(mappings.findById(ownMapping.getId())).isPresent();
    }

    @Test
    void anotherHealerReadsNoPrivateRow() throws Exception {
        List<String> open = new ArrayList<>();
        for (String url : ownRowReads()) {
            Answer answer = get(login(stranger), url);
            if (answer.status() != 404) {
                open.add(url + " -> " + answer.status());
            }
        }
        for (Listing listing : listings()) {
            for (String url : List.of(listing.url(), naming(listing.url(), owner))) {
                Answer answer = get(login(stranger), url);
                if (answer.status() != 200 || answer.body().contains(listing.own())) {
                    open.add(url + " -> " + answer.status());
                }
            }
        }
        assertThat(open).isEmpty();
    }

    @Test
    void aHealerCannotLinkAnotherHealersPrivateRows() throws Exception {
        String sharedProtocol = BASE + "/protocols/" + systemProtocol.getId() + "/chakra-colors";
        String theirs = BASE + "/protocols/" + ownProtocol.getId() + "/chakra-colors";

        assertThat(send(login(stranger), HttpMethod.POST, theirs,
                "{\"entries\":[{\"chakraId\":\"" + systemChakra.getId() + "\"}]}").status()).isEqualTo(404);
        assertThat(send(login(stranger), HttpMethod.POST, sharedProtocol,
                "{\"entries\":[{\"chakraId\":\"" + ownChakra.getId() + "\"}]}").status()).isEqualTo(404);
        assertThat(send(login(stranger), HttpMethod.POST, sharedProtocol,
                "{\"entries\":[{\"chakraId\":\"" + systemChakra.getId() + "\",\"cleansingColorIds\":[\""
                        + ownColor.getId() + "\"]}]}").status()).isEqualTo(404);
    }

    @Test
    void aHealerSeesSharedRowsAndTheirOwn() throws Exception {
        List<String> missing = new ArrayList<>();
        for (Listing listing : listings()) {
            Answer answer = get(login(owner), listing.url());
            if (!answer.body().contains(listing.own())
                    || listing.system() != null && !answer.body().contains(listing.system())) {
                missing.add(listing.url() + " -> " + answer.status());
            }
        }
        for (String url : ownRowReads()) {
            Answer answer = get(login(owner), url);
            if (answer.status() != 200) {
                missing.add(url + " -> " + answer.status());
            }
        }
        for (String url : List.of(BASE + "/chakras/" + systemChakra.getId(), BASE + "/colors/" + systemColor.getId(),
                BASE + "/protocols/" + systemProtocol.getId())) {
            Answer answer = get(login(stranger), url);
            if (answer.status() != 200) {
                missing.add(url + " -> " + answer.status());
            }
        }
        assertThat(missing).isEmpty();
    }

    @Test
    void aHealerStillChangesTheirOwnRows() throws Exception {
        List<String> refused = new ArrayList<>();
        for (Write write : ownRowWrites("MINE-" + tag)) {
            Answer answer = send(login(owner), write.method(), write.url(), write.json());
            if (answer.status() != 200) {
                refused.add(write.method() + " " + write.url() + " -> " + answer.status() + " " + answer.body());
            }
        }
        assertThat(refused).isEmpty();
    }

    @Test
    void sharedRowsStayClosedToAHealer() throws Exception {
        List<Write> writes = new ArrayList<>(
                updates("TAKEN-" + tag, systemChakra.getId(), systemColor.getId(), systemProtocol.getId()));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/chakras/" + systemChakra.getId(), null));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/colors/" + systemColor.getId(), null));
        writes.add(new Write(HttpMethod.DELETE, BASE + "/protocols/" + systemProtocol.getId(), null));
        for (Write write : writes) {
            assertThat(send(login(owner), write.method(), write.url(), write.json()).status())
                    .as(write.method() + " " + write.url()).isEqualTo(403);
        }
    }

    @Test
    void aSuperAdminKeepsTheirAccess() throws Exception {
        Cookie admin = superAdmin();
        for (String url : ownRowReads()) {
            assertThat(get(admin, url).status()).as(url).isEqualTo(200);
        }
        for (Listing listing : listings()) {
            assertThat(get(admin, naming(listing.url(), owner)).body()).as(listing.url()).contains(listing.own());
            assertThat(get(admin, listing.url()).body()).as(listing.url()).doesNotContain(listing.own());
        }
        for (Write write : ownRowWrites("ADMIN-" + tag)) {
            Answer answer = send(admin, write.method(), write.url(), write.json());
            assertThat(answer.status()).as(write.method() + " " + write.url() + " " + answer.body()).isEqualTo(200);
        }
    }

    @Test
    void aRemovedCaseOrPatientIsStillClosedToOthers() throws Exception {
        UUID patientId;
        UUID caseId;
        TenantContext.set(owner);
        try {
            Patient patient = patients.saveAndFlush(Patient.create(new PatientCreateRequest("Asha", "Rao", null, null,
                    null, null, "9876543210", null, null, null, null, null, null, null), owner));
            HealingCase healingCase = cases.saveAndFlush(HealingCase.create(patient.getId(), owner,
                    Declaration.builder().patientConsent(true).healerDeclaration(true).patientSignature("Asha Rao")
                            .healerSignature("H").signedAt(Instant.now()).build()));
            patientId = patient.getId();
            caseId = healingCase.getId();
            HealerProtocolUnderstanding understanding = new HealerProtocolUnderstanding();
            understanding.setHealingCaseId(caseId);
            understanding.setHealerId(owner);
            understanding.setCompletionDate(LocalDate.now());
            understanding.setChakraReasonsJson("{\"Crown\":\"REASON-" + tag + "\"}");
            understandings.saveAndFlush(understanding);
            healingCase = cases.findById(caseId).orElseThrow();
            healingCase.softDelete();
            cases.saveAndFlush(healingCase);
            patient = patients.findById(patientId).orElseThrow();
            patient.softDelete();
            patients.saveAndFlush(patient);
        } finally {
            TenantContext.clear();
        }

        Answer understandingRead = get(login(stranger), "/api/v1/cases/" + caseId + "/protocol-understanding");
        Answer patientCases = get(login(stranger), "/api/v1/cases/patient/" + patientId);

        assertThat(understandingRead.status()).as(understandingRead.body()).isEqualTo(404);
        assertThat(patientCases.status()).as(patientCases.body()).isEqualTo(404);
    }

    private ProtocolChakra link(ProtocolCatalog protocol, ChakraCatalog chakra, UUID healerId) {
        return protocolChakras.saveAndFlush(ProtocolChakra.builder().protocol(protocol).chakra(chakra)
                .healerId(healerId).build());
    }

    @Test
    void aHealerCannotMapAnotherHealersPrivateColour() throws Exception {
        String body = "{\"protocolName\":\"MAP2-" + tag + "\",\"colorIds\":[\"" + ownColor.getId()
                + "\"],\"usageType\":\"CLEANSING\",\"chakraName\":\"Crown\"}";
        String shared = "{\"protocolName\":\"MAP2-" + tag + "\",\"colorIds\":[\"" + systemColor.getId()
                + "\"],\"usageType\":\"CLEANSING\",\"chakraName\":\"Crown\"}";

        assertThat(send(login(stranger), HttpMethod.POST, BASE + "/protocol-mappings", body).status()).isEqualTo(404);
        assertThat(send(login(stranger), HttpMethod.POST, BASE + "/protocol-mappings", shared).status()).isEqualTo(200);
        assertThat(send(login(owner), HttpMethod.POST, BASE + "/protocol-mappings", body).status()).isEqualTo(200);
    }

    @Test
    void aHealerReadsNoChakraColoursOfAnotherHealersProtocol() throws Exception {
        link(ownProtocol, systemChakra, null);

        String theirs = BASE + "/protocols/" + ownProtocol.getId() + "/chakra-colors";
        assertThat(get(login(stranger), theirs).status()).isEqualTo(404);
        assertThat(get(login(owner), theirs).status()).isEqualTo(200);
        assertThat(get(superAdmin(), theirs).status()).isEqualTo(200);
        assertThat(get(login(stranger), BASE + "/protocols/" + systemProtocol.getId() + "/chakra-colors").status())
                .isEqualTo(200);
    }

    @Test
    void aSharedProtocolShowsNoPrivateChakraOrColourOfAnotherHealer() throws Exception {
        ProtocolChakra sharedLink = link(systemProtocol, systemChakra, null);
        protocolChakraColors.saveAndFlush(ProtocolChakraColor.builder().protocolChakra(sharedLink).color(ownColor)
                .usageType(ColorUsageType.CLEANSING).build());
        protocolChakraColors.saveAndFlush(ProtocolChakraColor.builder().protocolChakra(sharedLink).color(systemColor)
                .usageType(ColorUsageType.CLEANSING).build());
        link(systemProtocol, ownChakra, null);
        String url = BASE + "/protocols/" + systemProtocol.getId() + "/chakra-colors";

        Answer stranger1 = get(login(stranger), url);
        Answer owner1 = get(login(owner), url);

        assertThat(stranger1.status()).isEqualTo(200);
        assertThat(stranger1.body()).contains(systemColor.getId().toString()).contains(systemChakra.getName())
                .doesNotContain(ownColor.getId().toString()).doesNotContain(ownChakra.getName());
        assertThat(owner1.body()).contains(ownColor.getId().toString()).contains(ownChakra.getName());
    }

    @Test
    void anotherHealersProtocolChakraLinkIsNotFoundForEditAndDelete() throws Exception {
        ProtocolChakra theirs = link(ownProtocol, ownChakra, owner);
        String url = BASE + "/protocols/" + ownProtocol.getId() + "/chakra-colors/" + theirs.getId();

        assertThat(send(login(stranger), HttpMethod.PUT, url,
                "{\"cleansingColorIds\":[],\"energisingColorIds\":[]}").status()).isEqualTo(404);
        assertThat(send(login(stranger), HttpMethod.DELETE, url, null).status()).isEqualTo(404);
        assertThat(send(login(owner), HttpMethod.PUT, url,
                "{\"cleansingColorIds\":[],\"energisingColorIds\":[]}").status()).isEqualTo(200);
        assertThat(send(login(owner), HttpMethod.DELETE, url, null).status()).isEqualTo(200);
    }

    @Test
    void theColourLookupOfASharedLinkOmitsAnotherHealersPrivateColour() throws Exception {
        ProtocolChakra sharedLink = link(systemProtocol, systemChakra, null);
        protocolChakraColors.saveAndFlush(ProtocolChakraColor.builder().protocolChakra(sharedLink).color(ownColor)
                .usageType(ColorUsageType.CLEANSING).build());
        protocolChakraColors.saveAndFlush(ProtocolChakraColor.builder().protocolChakra(sharedLink).color(systemColor)
                .usageType(ColorUsageType.CLEANSING).build());
        String url = BASE + "/protocols/colors?protocolIds=" + systemProtocol.getId() + "&chakraIds="
                + systemChakra.getId();

        Answer stranger1 = get(login(stranger), url);
        Answer owner1 = get(login(owner), url);

        assertThat(stranger1.status()).isEqualTo(200);
        assertThat(stranger1.body()).contains(systemColor.getId().toString())
                .doesNotContain(ownColor.getId().toString());
        assertThat(owner1.body()).contains(ownColor.getId().toString()).contains(systemColor.getId().toString());
    }
}
