package com.pranicdoc.cph.healing.caseimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.FeedbackSource;
import com.pranicdoc.cph.common.enums.FeedbackType;
import com.pranicdoc.cph.common.enums.Gender;
import com.pranicdoc.cph.common.enums.ScanType;
import com.pranicdoc.cph.common.tenant.TenantContext;
import com.pranicdoc.cph.healing.model.ChakraScan;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What each checked value of a sheet becomes, and which ones are refused with a sentence the healer can act on. */
class ImportedSheetTest {

    private static final List<SelectedProtocol> PROTOCOL =
            List.of(new SelectedProtocol(UUID.randomUUID(), "Migraine headache", "Advanced Pranic Healing", 84));

    private final Map<String, String> values = new HashMap<>();
    private final ChakraCatalog basic = chakra("Basic Chakra");
    private final ChakraCatalog mengMein = chakra("Meng Mein");

    @BeforeEach
    void aCompleteSheet() {
        TenantContext.set(UUID.randomUUID());
        put("patient.firstName", "Sunita", "patient.lastName", "Patel", "patient.contact", "90000 00041",
                "patient.gender", "F", "case.condition", "Migraine", "symptom.1", "Headache", "symptom.2", "Poor sleep",
                "session.1.number", "1", "session.1.date", "2024-06-03", "session.1.score.1", "8",
                "session.1.score.2", "7", "session.2.number", "2", "session.2.date", "2024-06-10",
                "session.2.score.1", "0", "closing.continued", "no", "closing.comments", "Went well");
    }

    @AfterEach
    void clearTenant() {
        TenantContext.clear();
    }

    private static ChakraCatalog chakra(String name) {
        ChakraCatalog row = ChakraCatalog.builder().name(name).code(name).build();
        row.setId(UUID.randomUUID());
        return row;
    }

    private void put(String... pairs) {
        for (int i = 0; i < pairs.length; i += 2) {
            values.put(pairs[i], pairs[i + 1]);
        }
    }

    private HealingCase build(List<SelectedProtocol> protocols) {
        ImportedSheet sheet = new ImportedSheet(values);
        HealingCase target = HealingCase.create(UUID.randomUUID(), TenantContext.get(),
                sheet.declaration("Sunita Patel", "Asha Rao"));
        sheet.fill(target, protocols, List.of(basic, mengMein), "Asha Rao");
        return target;
    }

    private void refused(String message) {
        assertThatIllegalArgumentException().isThrownBy(() -> build(PROTOCOL)).withMessage(message);
    }

    @Test
    void aFinishedSheetIsAClosedCaseWithItsSessionsInOrder() {
        HealingCase made = build(PROTOCOL);

        assertThat(made.getStatus()).isEqualTo(CaseStatus.CLOSED);
        assertThat(made.getCreditChargedAt()).isNull();
        assertThat(made.getMedicalCondition()).isEqualTo("Migraine");
        assertThat(made.getChiefComplaints()).singleElement().matches(row -> row.isLegacy());
        assertThat(made.getSessions()).extracting(HealingSession::getSessionNumber).containsExactly(1, 2);
        assertThat(made.getSessions()).allMatch(s -> s.getStartTime() == null && s.getEndTime() == null);
        assertThat(made.getClosure().getClosureDate()).isEqualTo(LocalDate.of(2024, 6, 10));
        assertThat(made.getClosure().getHealingCount()).isEqualTo(2);
        assertThat(made.getClosure().getAdditionalComments()).isEqualTo("Went well");
    }

    /** The sheet counts discomfort, where 10 is worst. The app stores 10 minus that. */
    @Test
    void scoresAreTurnedAroundAndPointAtTheirSymptom() {
        HealingCase made = build(PROTOCOL);

        var first = made.getSessions().get(0).getSymptomFeedbacks();
        assertThat(first).extracting(f -> f.getRating()).containsExactlyInAnyOrder(2, 3);
        assertThat(first).allMatch(f -> f.getSource() == FeedbackSource.MANUAL);
        assertThat(made.getSessions().get(1).getSymptomFeedbacks()).singleElement()
                .matches(f -> f.getRating() == 10 && f.getCaseSymptomId().equals(made.getSymptoms().get(0).getId()));
    }

    @Test
    void theStatusFollowsTheClosingPage() {
        put("closing.continued", "yes");
        assertThat(build(PROTOCOL).getStatus()).isEqualTo(CaseStatus.CONTINUED);

        put("closing.continued", "");
        HealingCase open = build(PROTOCOL);
        assertThat(open.getStatus()).isEqualTo(CaseStatus.ACTIVE);
        assertThat(open.getClosure().getAdditionalComments()).as("comments are kept").isEqualTo("Went well");
    }

    @Test
    void aCaseWithoutAPickedProtocolStaysActive() {
        assertThat(build(List.of()).getStatus()).isEqualTo(CaseStatus.ACTIVE);
    }

    @Test
    void scanCellsBecomeReadingsAndUnknownChakrasBecomeNotes() {
        put("scan.1.session", "2", "scan.1.row.1.name", "Basic", "scan.1.row.1.energyBefore", "C",
                "scan.1.row.1.activationBefore", "Overactivated", "scan.1.row.1.energyAfter", "N",
                "scan.1.row.4.name", "MengMein", "scan.1.row.15.name", "Liver", "scan.1.row.15.energyBefore", "D");

        HealingSession second = build(PROTOCOL).getSessions().get(1);

        assertThat(second.getScans()).extracting(ChakraScan::getScanType)
                .containsExactly(ScanType.PRE, ScanType.POST);
        assertThat(second.getScans().get(0).getReadings()).singleElement().matches(r ->
                r.getChakraId().equals(basic.getId()) && "Congested".equals(r.getEnergyLevel())
                        && "Overactivated".equals(r.getActivationLevel()));
        assertThat(second.getScans().get(0).getNotes()).isEqualTo("Liver: Depleted");
        assertThat(second.getScans().get(1).getReadings()).singleElement()
                .matches(r -> "Normal".equals(r.getEnergyLevel()) && r.getActivationLevel() == null);
    }

    @Test
    void feedbackGoesToItsSessionAndTheFinalOneToTheLast() {
        put("feedback.1.text", "Slept better", "feedback.1.session", "1", "final.text", "No headaches now",
                "final.date", "2024-06-20");

        HealingCase made = build(PROTOCOL);

        assertThat(made.getSessions().get(0).getQualitativeFeedbacks()).singleElement().matches(q ->
                q.getFeedbackType() == FeedbackType.INTERIM && q.getHealingDate().equals(LocalDate.of(2024, 6, 3)));
        assertThat(made.getSessions().get(1).getQualitativeFeedbacks()).singleElement().matches(q ->
                q.getFeedbackType() == FeedbackType.FINAL && q.getHealingDate().equals(LocalDate.of(2024, 6, 20)));
    }

    @Test
    void theSignatureIsKeptOnlyWhenTheHealerSaysTheSheetIsSigned() {
        assertThat(build(PROTOCOL).getDeclaration().getPatientSignature()).isNull();
        put("case.signed", "yes");
        assertThat(build(PROTOCOL).getDeclaration().getPatientSignature()).isEqualTo("Sunita Patel");
        assertThat(build(PROTOCOL).getDeclaration().isPatientConsent()).isTrue();
    }

    @Test
    void patientDetailsAreCleanedAndFindingsBecomeNotes() {
        put("case.labFindings", "Hb 11", "history.hypertension", "yes");

        PatientCreateRequest patient = new ImportedSheet(values).patient();

        assertThat(patient.contact()).isEqualTo("9000000041");
        assertThat(patient.gender()).isEqualTo(Gender.F);
        assertThat(patient.medicalHistory().hypertension()).isTrue();
        assertThat(patient.medicalHistory().additionalNotes()).isEqualTo("Lab findings: Hb 11");
    }

    @Test
    void anEmptyHistoryPageIsNoHistory() {
        assertThat(new ImportedSheet(values).patient().medicalHistory()).isNull();
    }

    @Test
    void aShortPhoneIsRefused() {
        put("patient.contact", "9000 004");
        assertThatIllegalArgumentException().isThrownBy(() -> new ImportedSheet(values).patient())
                .withMessage("Phone needs 10 to 15 digits");
    }

    @Test
    void aSessionWithoutADateIsRefused() {
        put("session.2.date", "");
        refused("Healing 2 needs a date");
    }

    @Test
    void aRepeatedHealingNumberIsRefused() {
        put("session.2.number", "1");
        refused("Healing 1 is there twice");
    }

    @Test
    void aScoreOutsideTheScaleIsRefused() {
        put("session.1.score.1", "11");
        refused("The score for Headache in healing 1 must be a number from 0 to 10");
    }

    @Test
    void scoresWithoutASymptomNameAreRefusedNotDropped() {
        put("session.1.score.3", "4");
        refused("Name symptom 3, the sessions have scores for it");
    }

    @Test
    void aScanWithoutItsSessionIsRefused() {
        put("scan.1.row.1.name", "Basic", "scan.1.row.1.energyBefore", "C");
        refused("Pick which healing the chakra scan is from");
    }

    @Test
    void aFutureDateIsRefused() {
        put("session.2.date", LocalDate.now().plusDays(3).toString());
        refused("The date of healing 2 can't be in the future");
    }

    @Test
    void textLongerThanItsBoxIsRefusedWithBothCounts() {
        put("case.details", "x".repeat(501));
        refused("Healing details can be at most 500 characters (it has 501)");
    }
}
