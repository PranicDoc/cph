package com.pranicdoc.cph.analytics.service;

import com.pranicdoc.cph.analytics.dto.CertificationCase;
import com.pranicdoc.cph.analytics.dto.CertificationOverview.TypeProgress;
import com.pranicdoc.cph.analytics.dto.CertificationTarget;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.CertificationLevel;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.model.CaseClosure;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import com.pranicdoc.cph.patient.model.Patient;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.support.TestRedisConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The certification tracker's queries and rules against a real schema on H2. */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class CertificationServiceIntegrationTest {

    private static final LocalDate MARCH = LocalDate.of(2026, 3, 1);

    @Autowired private CertificationService service;
    @Autowired private CaseRepository cases;
    @Autowired private PatientRepository patients;
    @Autowired private HealerRepository healers;
    @Autowired private TransactionTemplate tx;

    private UUID healer;

    @BeforeEach
    void seed() {
        healer = healers.saveAndFlush(Healer.builder().fullName("H").email(UUID.randomUUID() + "@x.com")
                .role(Role.HEALER).build()).getId();
        TenantContext.set(healer);
    }

    @AfterEach
    void clear() {
        TenantContext.clear();
    }

    private void caseWithPages(CaseStatus status, String basic, String advanced, String psychotherapy, LocalDate closedOn) {
        tx.executeWithoutResult(t -> {
            Patient patient = patients.save(Patient.create(new PatientCreateRequest("Asha", "Rao", null, null, null,
                    null, "9876543210", null, null, null, null, null, null, null), healer));
            HealingCase healingCase = HealingCase.create(patient.getId(), healer,
                    Declaration.builder().patientConsent(true).healerDeclaration(true)
                            .patientSignature("Asha Rao").healerSignature("H").signedAt(Instant.now()).build());
            healingCase.setStatus(status);
            healingCase.setBasicBookPg(basic);
            healingCase.setAdvancedBookPg(advanced);
            healingCase.setPsychotherapyPg(psychotherapy);
            if (closedOn != null) {
                CaseClosure closure = CaseClosure.builder().healingCase(healingCase).closureDate(closedOn).build();
                closure.setHealerId(healer); // comes from the signed-in healer in the app
                healingCase.setClosure(closure);
            }
            cases.save(healingCase);
        });
    }

    private static CertificationTarget acph(LocalDate countFrom) {
        return new CertificationTarget(CertificationLevel.ACPH, 10, 10, 5, countFrom);
    }

    @Test
    void anExistingHealerHasNoTargetUntilTheyAnswer() {
        assertThat(service.overview(healer).target()).isNull();

        service.setTarget(healer, new CertificationTarget(CertificationLevel.NONE, 3, 0, 0, MARCH));

        assertThat(service.overview(healer).target())
                .isEqualTo(new CertificationTarget(CertificationLevel.NONE, 0, 0, 0, null));
    }

    @Test
    void aCaseCountsOnceInItsHighestType() {
        caseWithPages(CaseStatus.CLOSED, "12", "", "", MARCH);
        caseWithPages(CaseStatus.CLOSED, "12", "90", "", MARCH);
        caseWithPages(CaseStatus.CLOSED, "12", "90", "7", MARCH);
        caseWithPages(CaseStatus.CLOSED, null, null, null, MARCH);
        caseWithPages(CaseStatus.ACTIVE, null, "90", null, null);
        caseWithPages(CaseStatus.DRAFT, null, "90", null, null);

        assertThat(service.setTarget(healer, acph(null)).progress()).containsExactlyInAnyOrder(
                new TypeProgress("BASIC", 1, 0),
                new TypeProgress("ADVANCED", 1, 1),
                new TypeProgress("PSYCHOTHERAPY", 1, 0),
                new TypeProgress("UNSORTED", 1, 0));
    }

    @Test
    void casesClosedBeforeTheChosenDayAreLeftOut() {
        caseWithPages(CaseStatus.CLOSED, "12", null, null, MARCH.minusDays(1));
        caseWithPages(CaseStatus.CLOSED, "12", null, null, MARCH);

        assertThat(service.setTarget(healer, acph(MARCH)).progress())
                .containsExactly(new TypeProgress("BASIC", 1, 0));
        assertThat(service.closedCases(healer, "BASIC", PageRequest.of(0, 10)).content())
                .extracting(CertificationCase::closureDate).containsExactly(MARCH);
    }

    @Test
    void aContinuedCaseCountsLikeAClosedOneUntilItIsOpenAgain() {
        caseWithPages(CaseStatus.CLOSED, "12", null, null, MARCH);
        caseWithPages(CaseStatus.CONTINUED, "12", null, null, MARCH.plusDays(1));
        caseWithPages(CaseStatus.CONTINUED, "12", null, null, MARCH.minusDays(1));
        caseWithPages(CaseStatus.ACTIVE, "12", null, null, MARCH); // continued, then given another session

        assertThat(service.setTarget(healer, acph(MARCH)).progress())
                .containsExactly(new TypeProgress("BASIC", 2, 1));
        assertThat(service.closedCases(healer, "BASIC", PageRequest.of(0, 10)).content())
                .extracting(CertificationCase::closureDate).containsExactly(MARCH.plusDays(1), MARCH);
    }

    @Test
    void aTargetOfNoCasesIsRefused() {
        assertThatThrownBy(() -> service.setTarget(healer, new CertificationTarget(CertificationLevel.CPP, 0, 0, 0, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
