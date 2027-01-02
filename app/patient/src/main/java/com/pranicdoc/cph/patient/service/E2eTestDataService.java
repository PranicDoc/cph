package com.pranicdoc.cph.patient.service;

import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.TestHealerId;
import com.pranicdoc.cph.patient.repository.PatientRepository;
import com.pranicdoc.cph.patient.repository.PatientRepository.ErasableRow;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Erases the patients the end-to-end tests register. It never erases anything else: the patient must belong to
 * the one configured test healer and carry the tests' name, {@code E2E Patient-...}.
 */
@Service
@Slf4j
public class E2eTestDataService {

    private static final String FIRST_NAME = "E2E";
    private static final Pattern LAST_NAME = Pattern.compile("Patient-[A-Za-z0-9-]+");

    private final PatientRepository patients;
    private final RecordPurger purger;
    private final JwtService jwtService;
    private final UUID testHealerId;
    private final Duration tokenTtl;

    public E2eTestDataService(PatientRepository patients, RecordPurger purger, JwtService jwtService,
                              @Value("${app.e2e.test-healer-id:}") String testHealerId,
                              @Value("${app.e2e.token-ttl:PT5M}") Duration tokenTtl) {
        this.patients = patients;
        this.purger = purger;
        this.jwtService = jwtService;
        this.testHealerId = TestHealerId.parse(testHealerId);
        this.tokenTtl = tokenTtl;
    }

    /** A cleanup token for the test healer. The caller has already been proved to be them. */
    public String issueToken() {
        log.info("Issued an E2E cleanup token");
        return jwtService.generateE2eCleanupToken(testHealerId, tokenTtl);
    }

    public Duration tokenTtl() {
        return tokenTtl;
    }

    /**
     * Erases the test patient with this id or patient code.
     *
     * @return false, with nothing changed, if there is no such patient or it is not a test patient
     */
    @Transactional
    public boolean delete(String patientIdOrCode) {
        if (testHealerId == null) {
            return false;
        }
        Optional<ErasableRow> found = find(patientIdOrCode).filter(this::isTestPatient);
        found.ifPresent(row -> {
            UUID id = UUID.fromString(row.getId());
            purger.eraseConsents(id);
            purger.purgePatient(id);
            log.info("Erased E2E test patient {}", id);
        });
        return found.isPresent();
    }

    private Optional<ErasableRow> find(String idOrCode) {
        UUID id;
        try {
            id = UUID.fromString(idOrCode);
        } catch (IllegalArgumentException notAnId) {
            return patients.findErasableByCode(idOrCode.toUpperCase(Locale.ROOT));
        }
        return patients.findErasableById(id);
    }

    private boolean isTestPatient(ErasableRow row) {
        return testHealerId.toString().equalsIgnoreCase(row.getHealerId())
                && FIRST_NAME.equals(row.getFirstName())
                && row.getLastName() != null && LAST_NAME.matcher(row.getLastName()).matches();
    }
}
