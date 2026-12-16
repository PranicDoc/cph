package com.pranicdoc.cph.healing.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.ProtocolType;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.dto.CaseUpdateRequest;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.service.impl.CaseService;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.support.TestRedisConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/**
 * The case save as clients send it. A browser that still runs the previous UI sends names, books and page
 * numbers beside (or instead of) catalog ids; those requests must keep working.
 */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
@Transactional
class ProtocolApiCompatibilityTest {

    private static final String BOOK = "Advanced Pranic Healing";

    @MockitoBean private SecurityContextUtil security;
    @MockitoBean private HealerCacheService healerCacheService;

    @Autowired private CaseService caseService;
    @Autowired private CaseRepository cases;
    @Autowired private PatientRepository patients;
    @Autowired private HealerRepository healers;
    @Autowired private ProtocolCatalogRepository catalog;
    @Autowired private ObjectMapper objectMapper;

    private UUID healer;
    private UUID caseId;
    private ProtocolCatalog protocol;

    @BeforeEach
    void seed() {
        healer = healers.saveAndFlush(Healer.builder().fullName("H").email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
        TenantContext.set(healer);
        when(security.getCurrentRole()).thenReturn("HEALER");
        when(security.getCurrentHealerId()).thenReturn(healer);
        when(security.getCurrentHealerIdOrNull()).thenReturn(healer);
        protocol = catalog.saveAndFlush(ProtocolCatalog.builder().name("Migraine-" + UUID.randomUUID())
                .sourceBook(BOOK).pageNumber(95).protocolType(ProtocolType.PROTOCOL).build());
        Patient patient = patients.save(Patient.create(new PatientCreateRequest("Asha", "Rao", null, null, null,
                null, "9876543210", null, null, null, null, null, null, null), healer));
        HealingCase healingCase = HealingCase.create(patient.getId(), healer, Declaration.builder()
                .patientConsent(true).healerDeclaration(true).patientSignature("Asha Rao").healerSignature("H")
                .signedAt(Instant.now()).build());
        healingCase.setStatus(CaseStatus.ACTIVE);
        caseId = cases.saveAndFlush(healingCase).getId();
    }

    @AfterEach
    void clearTenant() {
        TenantContext.clear();
    }

    /** Saves the JSON as sent over the API; {@code %CASE%} and {@code %ID%} are filled in. */
    private <T> T save(String healingDetails, String extra, Function<HealingCase, T> read) throws Exception {
        String json = ("{\"healingCaseId\":\"%CASE%\","
                + "\"chiefComplaints\":[{\"problem\":\"headache\",\"durationValue\":3,\"durationUnit\":\"DAYS\"}],"
                + "\"healingDetails\":" + healingDetails + extra
                + ",\"complementaryTreatments\":false,\"infectiousIllness\":false}")
                .replace("%CASE%", caseId.toString()).replace("%ID%", protocol.getId().toString());
        caseService.updateCaseDetails(objectMapper.readValue(json, CaseUpdateRequest.class), null);
        cases.flush();
        return read.apply(cases.findById(caseId).orElseThrow());
    }

    private static String details(String protocolName, String protocols) {
        return "{\"protocolName\":\"" + protocolName + "\",\"bookReference\":\"\",\"detailedProtocol\":\"notes\","
                + "\"treatmentSteps\":[]" + protocols + "}";
    }

    @Test
    void thePreviousUiSendingFullProtocolsStillSaves() throws Exception {
        HealingCase saved = save(details("Stale", ",\"protocols\":[{\"protocolId\":\"%ID%\",\"protocolName\":\"Stale\","
                        + "\"bookReference\":\"" + BOOK + "\",\"pgNo\":1}]"),
                ",\"basicBookPg\":\"\",\"advancedBookPg\":\"1\",\"psychotherapyPg\":\"\"", c -> c);

        assertThat(saved.getHealingDetails().getProtocolName()).isEqualTo(protocol.getName());
        assertThat(saved.getAdvancedBookPg()).isEqualTo("95");
    }

    @Test
    void aProtocolTheCatalogNoLongerHasIsSavedAsThePreviousUiSendsIt() throws Exception {
        UUID gone = UUID.randomUUID();

        HealingCase saved = save(details("Removed", ",\"protocols\":[{\"protocolId\":\"" + gone
                        + "\",\"protocolName\":\"Removed\",\"bookReference\":\"" + BOOK + "\",\"pgNo\":7}]"),
                ",\"advancedBookPg\":\"7\"", c -> c);

        assertThat(saved.getHealingDetails().getProtocols())
                .containsExactly(new SelectedProtocol(null, "Removed", BOOK, 7));
        assertThat(saved.getAdvancedBookPg()).isEqualTo("7");
    }

    @Test
    void anEmptyListKeepsTheNameAndPageNumbersSentBesideIt() throws Exception {
        HealingCase saved = save(details("Written by hand", ",\"protocols\":[]"),
                ",\"basicBookPg\":\"5\"", c -> c);

        assertThat(saved.getHealingDetails().getProtocolName()).isEqualTo("Written by hand");
        assertThat(saved.getBasicBookPg()).isEqualTo("5");
    }

    @Test
    void aRequestWithoutAListBehavesAsBefore() throws Exception {
        HealingCase saved = save(details("Headache", ""), ",\"basicBookPg\":\"12\"", c -> c);

        assertThat(saved.getHealingDetails().getProtocolName()).isEqualTo("Headache");
        assertThat(saved.getBasicBookPg()).isEqualTo("12");
    }

    @Test
    void theNewUiNeedsToSendOnlyTheId() throws Exception {
        HealingCase saved = save("{\"bookReference\":\"\",\"detailedProtocol\":\"\",\"treatmentSteps\":[],"
                + "\"protocols\":[{\"protocolId\":\"%ID%\"}]}", "", c -> c);

        assertThat(saved.getHealingDetails().getProtocolName()).isEqualTo(protocol.getName());
        assertThat(saved.getAdvancedBookPg()).isEqualTo("95");
    }

    @Test
    void removingEveryProtocolInTheNewUiClearsTheNameAndPageNumbers() throws Exception {
        theNewUiNeedsToSendOnlyTheId();

        HealingCase saved = save("{\"bookReference\":\"\",\"detailedProtocol\":\"notes\",\"treatmentSteps\":[],"
                + "\"protocols\":[]}", "", c -> c);

        assertThat(saved.getHealingDetails().getProtocolName()).isEmpty();
        assertThat(saved.getAdvancedBookPg()).isNullOrEmpty();
    }

    @Test
    void anUnknownIdWithNothingElseIsStillRefused() {
        assertThatThrownBy(() -> save("{\"detailedProtocol\":\"\",\"treatmentSteps\":[],\"protocols\":[{\"protocolId\":\""
                + UUID.randomUUID() + "\"}]}", "", c -> c)).isInstanceOf(IllegalArgumentException.class);
    }
}
