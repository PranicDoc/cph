package com.pranicdoc.cph.patient.service;

import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.patient.repository.PatientRepository.ErasableRow;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The guards on the one delete that can run against production on every deploy. */
class E2eTestDataServiceTest {

    private final PatientRepository patients = mock(PatientRepository.class);
    private final RecordPurger purger = mock(RecordPurger.class);
    private final JwtService jwt = mock(JwtService.class);
    private final UUID testHealer = UUID.randomUUID();
    private final UUID patient = UUID.randomUUID();
    private final E2eTestDataService service = serviceFor(testHealer.toString());

    @Test
    void deletesTheTestHealersTestPatient_byId() {
        givenById(testHealer, "E2E", "Patient-123456-1");

        assertThat(service.delete(patient.toString())).isTrue();

        verify(purger).eraseConsents(patient);
        verify(purger).purgePatient(patient);
    }

    @Test
    void deletesByPatientCode_inAnyCase() {
        givenByCode("PT-K7M2Q9", testHealer, "E2E", "Patient-local-17");

        assertThat(service.delete("pt-k7m2q9")).isTrue();

        verify(purger).purgePatient(patient);
    }

    @Test
    void refusesAnotherHealersPatient_byIdAndByCode() {
        givenById(UUID.randomUUID(), "E2E", "Patient-123456-1");
        givenByCode("PT-K7M2Q9", UUID.randomUUID(), "E2E", "Patient-123456-1");

        assertThat(service.delete(patient.toString())).isFalse();
        assertThat(service.delete("PT-K7M2Q9")).isFalse();

        verify(purger, never()).purgePatient(any());
    }

    @Test
    void refusesAnUnclaimedPatient() {
        givenById(null, "E2E", "Patient-123456-1");

        assertThat(service.delete(patient.toString())).isFalse();

        verify(purger, never()).purgePatient(any());
    }

    @Test
    void refusesTheTestHealersPatientWithAnyOtherName() {
        for (String[] name : new String[][]{{"Ravi", "Patient-1"}, {"e2e", "Patient-1"}, {"E2E", "Patient"},
                {"E2E", "Patient-"}, {"E2E", "Kumar"}, {"E2E", "Patient-1 Kumar"}, {"E2E Patient-1", "Kumar"}}) {
            givenById(testHealer, name[0], name[1]);

            assertThat(service.delete(patient.toString())).as(String.join(" ", name)).isFalse();
        }
        verify(purger, never()).purgePatient(any());
    }

    @Test
    void refusesWhatDoesNotExist() {
        when(patients.findErasableById(any())).thenReturn(Optional.empty());
        when(patients.findErasableByCode(anyString())).thenReturn(Optional.empty());

        assertThat(service.delete(UUID.randomUUID().toString())).isFalse();
        assertThat(service.delete("PT-ZZZZZZ")).isFalse();
        assertThat(service.delete("' OR 1=1 --")).isFalse();

        verify(purger, never()).purgePatient(any());
    }

    @Test
    void withNoTestHealerConfigured_nothingIsEvenLookedUp() {
        for (String unset : new String[]{"", "not-a-uuid"}) {
            assertThat(serviceFor(unset).delete(patient.toString())).isFalse();
        }
        verifyNoInteractions(patients, purger);
    }

    private E2eTestDataService serviceFor(String configured) {
        return new E2eTestDataService(patients, purger, jwt, configured, Duration.ofMinutes(5));
    }

    private void givenById(UUID healer, String first, String last) {
        ErasableRow row = row(healer, first, last);
        when(patients.findErasableById(patient)).thenReturn(Optional.of(row));
    }

    private void givenByCode(String code, UUID healer, String first, String last) {
        ErasableRow row = row(healer, first, last);
        when(patients.findErasableByCode(code)).thenReturn(Optional.of(row));
    }

    private ErasableRow row(UUID healer, String first, String last) {
        ErasableRow row = mock(ErasableRow.class);
        when(row.getId()).thenReturn(patient.toString());
        when(row.getHealerId()).thenReturn(healer == null ? null : healer.toString());
        when(row.getFirstName()).thenReturn(first);
        when(row.getLastName()).thenReturn(last);
        return row;
    }
}
