package com.pranicdoc.cph.healing.caseimport;

import com.github.f4b6a3.uuid.UuidCreator;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.FeedbackSource;
import com.pranicdoc.cph.common.enums.FeedbackType;
import com.pranicdoc.cph.common.enums.Gender;
import com.pranicdoc.cph.common.enums.MaritalStatus;
import com.pranicdoc.cph.common.enums.ScanType;
import com.pranicdoc.cph.common.enums.SessionStatus;
import com.pranicdoc.cph.common.validation.TextLimits;
import com.pranicdoc.cph.healing.model.CaseChiefComplaint;
import com.pranicdoc.cph.healing.model.CaseClosure;
import com.pranicdoc.cph.healing.model.CaseMedication;
import com.pranicdoc.cph.healing.model.CaseSymptom;
import com.pranicdoc.cph.healing.model.ChakraReading;
import com.pranicdoc.cph.healing.model.ChakraScan;
import com.pranicdoc.cph.healing.model.Declaration;
import com.pranicdoc.cph.healing.model.DeclarationDates;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingDetails;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.model.QualitativeFeedback;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.healing.model.SymptomFeedback;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.patient.dto.MedicalHistoryRequest;
import com.pranicdoc.cph.patient.dto.PatientCreateRequest;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The checked values of one sheet, turned into the records a case is made of. It only builds them: nothing is
 * saved and nobody is messaged here. A value that cannot be used is an {@link IllegalArgumentException} that
 * names the box, so the healer knows what to correct.
 */
final class ImportedSheet {

    private static final Pattern PHONE = Pattern.compile("^\\+?[0-9]{10,15}$");
    private static final Pattern NUMBERED = Pattern.compile("^(session|symptom|scan|feedback)\\.(\\d{1,3})(\\..+)?$");

    private static final Pattern SCORE = Pattern.compile("^session\\.\\d{1,3}\\.score\\.(\\d{1,2})$");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+$");

    private final Map<String, String> values;
    private final Map<Integer, CaseSymptom> symptomByNumber = new TreeMap<>();

    ImportedSheet(Map<String, String> values) {
        this.values = values;
    }

    // --- Patient ---

    String contact() {
        String contact = get("patient.contact");
        return contact == null ? null : contact.replaceAll("[\\s\\u00a0().-]", "");
    }

    PatientCreateRequest patient() {
        String first = require("patient.firstName", "First name", 50);
        String last = require("patient.lastName", "Last name", 50);
        String contact = contact();
        if (contact == null || !PHONE.matcher(contact).matches()) {
            throw new IllegalArgumentException("Phone needs 10 to 15 digits");
        }
        LocalDate dob = date("patient.dob", "Date of birth");
        String zip = get("patient.zip");
        if (zip != null && !zip.matches("^[0-9]{5,10}$")) {
            throw new IllegalArgumentException("Pincode needs 5 to 10 digits");
        }
        String email = text("patient.email", "Email", 255);
        if (email != null && !EMAIL.matcher(email).matches()) {
            throw new IllegalArgumentException("Email must be a valid email address");
        }
        String address = text("patient.address", "Address", 510);
        String line1 = address == null ? null : address.substring(0, Math.min(255, address.length()));
        String line2 = address == null || address.length() <= 255 ? null : address.substring(255);
        return new PatientCreateRequest(first, last, dob, choice("patient.gender", Gender.class),
                choice("patient.maritalStatus", MaritalStatus.class), email, contact,
                text("patient.occupation", "Occupation", TextLimits.SHORT_TEXT), line1, line2,
                text("patient.city", "City", 255), text("patient.state", "State", 255), zip, history());
    }

    /** Null when the medical history page is empty. The findings boxes have no field of their own, so they are notes. */
    MedicalHistoryRequest history() {
        List<String> notes = new ArrayList<>();
        addNote(notes, null, get("history.notes"));
        addNote(notes, "Lab findings", get("case.labFindings"));
        addNote(notes, "Other information", get("case.otherInfo"));
        boolean empty = notes.isEmpty() && values.entrySet().stream()
                .noneMatch(e -> e.getKey().startsWith("history.") && !isBlank(e.getValue()));
        if (empty) {
            return null;
        }
        String joined = String.join("\n", notes);
        limit(joined, "Additional notes with the findings", TextLimits.HISTORY_BOX);
        return new MedicalHistoryRequest(text("history.generalHealth", "General health", 255),
                text("history.diet", "Diet", 255), exercise(),
                text("history.exerciseFrequency", "Exercise frequency", 255), yesNo("history.hypertension"),
                yesNo("history.giIssues"), yesNo("history.stress"), yesNo("history.pregnant"),
                yesNo("history.cancer"), text("history.cancerLocation", "Cancer location", TextLimits.SHORT_TEXT),
                text("history.cancerDetails", "Cancer details", TextLimits.HISTORY_BOX),
                joined.isEmpty() ? null : joined);
    }

    /** The sheet only asks yes or no; the app keeps the kinds of exercise, with NONE for no. */
    private String exercise() {
        Boolean exercises = yesNo("history.exercise");
        return exercises == null ? text("history.exercise", "Exercise", 255) : exercises ? "YES" : "NONE";
    }

    private static void addNote(List<String> notes, String label, String value) {
        if (value != null) {
            notes.add(label == null ? value : label + ": " + value);
        }
    }

    // --- Case ---

    /** The catalog ids the healer picked, comma-separated in {@code case.protocols}. */
    List<SelectedProtocol> pickedProtocols() {
        String ids = get("case.protocols");
        if (ids == null) {
            return List.of();
        }
        try {
            return Arrays.stream(ids.split(",")).map(String::strip).filter(id -> !id.isEmpty())
                    .map(id -> new SelectedProtocol(UUID.fromString(id), null, null, null)).toList();
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Pick the protocol again");
        }
    }

    /**
     * What the healer confirmed at upload, dated as the sheet is. The patient's name goes in as a signature only
     * when the healer says the sheet is signed.
     */
    Declaration declaration(String patientName, String healerName) {
        LocalDate signedOn = date("case.signedOn", "Declaration date");
        return Declaration.builder()
                .patientConsent(true)
                .healerDeclaration(true)
                .patientSignature(Boolean.TRUE.equals(yesNo("case.signed")) ? patientName : null)
                .healerSignature(healerName)
                .signedAt(signedOn == null ? null : DeclarationDates.toSignedAt(signedOn))
                .build();
    }

    /** Fills a new case with everything but its patient, protocols and declaration, which the caller has set. */
    void fill(HealingCase target, List<SelectedProtocol> protocols, List<ChakraCatalog> chakras, String healerName) {
        condition(target);
        symptoms(target);
        medications(target);
        healingDetails(target, protocols);
        List<HealingSession> sessions = sessions(target);
        scans(sessions, chakras);
        feedback(sessions);
        target.getSessions().addAll(sessions);
        closing(target, sessions, !protocols.isEmpty(), healerName);
    }

    private void condition(HealingCase target) {
        String condition = text("case.condition", "Medical condition", TextLimits.MEDIUM_BOX);
        if (condition != null) {
            // One row without a duration, as cases from before the problem list have: completed on the next edit.
            CaseChiefComplaint row = new CaseChiefComplaint();
            row.setHealingCase(target);
            row.setProblem(condition);
            target.getChiefComplaints().add(row);
            target.setMedicalCondition(condition);
        }
        target.setComplementaryTreatments(yesNo("case.complementary"));
        target.setComplementaryDetails(text("case.complementaryDetails", "Other treatments", TextLimits.EXPLAIN));
        target.setInfectiousIllness(yesNo("case.infectious"));
        target.setInfectiousDetails(text("case.infectiousDetails", "Infectious illness", TextLimits.EXPLAIN));
    }

    /** In the order of the sheet's columns, so {@code symptom.2} is what {@code session.N.score.2} rates. */
    private void symptoms(HealingCase target) {
        for (int n : numbers("symptom")) {
            String name = text("symptom." + n, "Symptom " + n, TextLimits.SYMPTOM_NAME);
            if (name == null) {
                continue;
            }
            CaseSymptom symptom = CaseSymptom.builder().healingCase(target).symptomName(name).build();
            // Set here because each session's rating points at it by id.
            symptom.setId(UuidCreator.getTimeOrderedEpoch());
            symptomByNumber.put(n, symptom);
            target.getSymptoms().add(symptom);
        }
        values.forEach((field, value) -> {
            Matcher score = SCORE.matcher(field);
            if (score.matches() && !isBlank(value) && !symptomByNumber.containsKey(Integer.valueOf(score.group(1)))) {
                throw new IllegalArgumentException("Name symptom " + score.group(1) + ", the sessions have scores for it");
            }
        });
    }

    private void medications(HealingCase target) {
        for (int n = 1; n <= 6; n++) {
            String all = get("medication." + n);
            if (all == null) {
                continue;
            }
            // The app prints "name | dosage | when" with notes under it; anything else is all name.
            String[] lines = all.split("\n", 2);
            String[] parts = lines[0].split("\\|", 2);
            String notes = lines.length > 1 ? lines[1].strip() : null;
            target.getMedications().add(CaseMedication.builder().healingCase(target)
                    .medicationName(limit(parts[0].strip(), "Medication " + n, TextLimits.SHORT_TEXT))
                    .dosage(parts.length > 1
                            ? limit(parts[1].strip(), "Medication " + n + " dosage", TextLimits.SHORT_TEXT) : null)
                    .notes(limit(notes, "Medication " + n + " notes", TextLimits.NOTE))
                    .build());
        }
    }

    private void healingDetails(HealingCase target, List<SelectedProtocol> protocols) {
        String details = text("case.details", "Healing details", TextLimits.MEDIUM_BOX);
        if (details != null || !protocols.isEmpty()) {
            HealingDetails row = new HealingDetails();
            row.setHealingCase(target);
            row.setDetailedProtocol(details);
            row.recordProtocols(protocols, null);
            target.setHealingDetails(row);
        }
        // What the healer wrote in the page boxes wins over the pages of the picked protocols.
        String basic = text("case.basicPg", "Basic book page", 255);
        String advanced = text("case.advancedPg", "Advanced book page", 255);
        String psychotherapy = text("case.psychotherapyPg", "Psychotherapy page", 255);
        if (basic != null || advanced != null || psychotherapy != null) {
            target.setBasicBookPg(basic);
            target.setAdvancedBookPg(advanced);
            target.setPsychotherapyPg(psychotherapy);
        }
    }

    // --- Sessions ---

    private List<HealingSession> sessions(HealingCase target) {
        Map<Integer, HealingSession> byNumber = new TreeMap<>();
        for (int row : numbers("session")) {
            String prefix = "session." + row + ".";
            boolean empty = values.entrySet().stream()
                    .noneMatch(e -> e.getKey().startsWith(prefix) && !isBlank(e.getValue()));
            if (empty) {
                continue;
            }
            Integer number = integer(prefix + "number", "The healing number in row " + row, 1, 9999);
            if (number == null) {
                throw new IllegalArgumentException("Row " + row + " of the sessions needs a healing number");
            }
            LocalDate date = date(prefix + "date", "The date of healing " + number);
            if (date == null) {
                throw new IllegalArgumentException("Healing " + number + " needs a date");
            }
            HealingSession session = HealingSession.builder().healingCase(target).sessionNumber(number)
                    .sessionDate(date).status(SessionStatus.COMPLETED).build();
            if (byNumber.put(number, session) != null) {
                throw new IllegalArgumentException("Healing " + number + " is there twice");
            }
            symptomByNumber.forEach((n, symptom) -> {
                Integer score = integer(prefix + "score." + n,
                        "The score for " + symptom.getSymptomName() + " in healing " + number, 0, 10);
                if (score != null) {
                    session.getSymptomFeedbacks().add(SymptomFeedback.builder().healingSession(session)
                            .caseSymptomId(symptom.getId())
                            // The sheet counts discomfort (10 is worst); the app stores the opposite.
                            .rating(10 - score).healingDate(date).source(FeedbackSource.MANUAL).build());
                }
            });
        }
        return new ArrayList<>(byNumber.values());
    }

    private void scans(List<HealingSession> sessions, List<ChakraCatalog> chakras) {
        for (int n : numbers("scan")) {
            String prefix = "scan." + n + ".";
            ChakraScan before = ChakraScan.builder().scanType(ScanType.PRE).build();
            ChakraScan after = ChakraScan.builder().scanType(ScanType.POST).build();
            for (int row = 1; row <= 40; row++) {
                String cell = prefix + "row." + row + ".";
                String name = get(cell + "name");
                if (name == null) {
                    continue;
                }
                ChakraCatalog chakra = find(chakras, name);
                read(before, chakra, name, get(cell + "energyBefore"), get(cell + "activationBefore"));
                read(after, chakra, name, get(cell + "energyAfter"), get(cell + "activationAfter"));
            }
            if (isEmpty(before) && isEmpty(after)) {
                continue;
            }
            HealingSession session = sessionFor(sessions, prefix + "session", "the chakra scan");
            for (ChakraScan scan : List.of(before, after)) {
                if (isEmpty(scan)) {
                    continue;
                }
                ChakraScan existing = session.getScans().stream()
                        .filter(s -> s.getScanType() == scan.getScanType()).findFirst().orElse(null);
                if (existing != null) {
                    // A session with more chakras than one sheet holds goes on to a second one.
                    merge(existing, scan);
                } else {
                    scan.setHealingSession(session);
                    session.getScans().add(scan);
                }
            }
        }
    }

    private static boolean isEmpty(ChakraScan scan) {
        return scan.getReadings().isEmpty() && scan.getNotes() == null;
    }

    private static void merge(ChakraScan into, ChakraScan more) {
        for (ChakraReading reading : more.getReadings()) {
            if (into.getReadings().stream().noneMatch(r -> r.getChakraId().equals(reading.getChakraId()))) {
                reading.setChakraScan(into);
                into.getReadings().add(reading);
            }
        }
        if (more.getNotes() != null) {
            into.setNotes(into.getNotes() == null ? more.getNotes() : into.getNotes() + "\n" + more.getNotes());
        }
    }

    private static void read(ChakraScan scan, ChakraCatalog chakra, String name, String energy, String activation) {
        String energyLevel = level(energy, name, Map.of("C", "Congested", "D", "Depleted", "N", "Normal"));
        String activationLevel = level(activation, name,
                Map.of("U", "Underactivated", "O", "Overactivated", "N", "Normal"));
        if (energyLevel == null && activationLevel == null) {
            return;
        }
        if (chakra == null) {
            // Not in the catalog, such as an organ written by hand: kept as a note rather than lost.
            String line = name + ": " + (energyLevel == null ? "" : energyLevel)
                    + (energyLevel != null && activationLevel != null ? ", " : "")
                    + (activationLevel == null ? "" : activationLevel);
            scan.setNotes(scan.getNotes() == null ? line : scan.getNotes() + "\n" + line);
            return;
        }
        if (scan.getReadings().stream().anyMatch(r -> r.getChakraId().equals(chakra.getId()))) {
            throw new IllegalArgumentException(name + " is there twice in one chakra scan");
        }
        scan.getReadings().add(ChakraReading.builder().chakraScan(scan).chakraId(chakra.getId())
                .chakraName(chakra.getName()).energyLevel(energyLevel).activationLevel(activationLevel).build());
    }

    private static String level(String value, String chakra, Map<String, String> levels) {
        if (value == null) {
            return null;
        }
        String level = levels.get(value.strip().substring(0, 1).toUpperCase(Locale.ROOT));
        if (level == null) {
            throw new IllegalArgumentException("\"" + value + "\" isn't a scan result for " + chakra);
        }
        return level;
    }

    /** The sheet says "Basic", the catalog may say "Basic" or "Basic Chakra". */
    private static ChakraCatalog find(List<ChakraCatalog> chakras, String name) {
        String wanted = plain(name);
        return chakras.stream().filter(c -> plain(c.getName()).equals(wanted)).findFirst().orElse(null);
    }

    private static String plain(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("\\bchakra\\b", " ").replaceAll("[^a-z0-9]+", " ").strip();
    }

    // --- Feedback and closing ---

    private void feedback(List<HealingSession> sessions) {
        for (int n : numbers("feedback")) {
            String text = text("feedback." + n + ".text", "Interim feedback " + n, TextLimits.INTERIM_FEEDBACK);
            if (text != null) {
                HealingSession session = sessionFor(sessions, "feedback." + n + ".session", "interim feedback " + n);
                LocalDate date = date("feedback." + n + ".date", "The date of interim feedback " + n);
                add(session, FeedbackType.INTERIM, text, date == null ? session.getSessionDate() : date);
            }
        }
        String text = text("final.text", "Final feedback", TextLimits.FINAL_FEEDBACK);
        if (text != null) {
            if (sessions.isEmpty()) {
                throw new IllegalArgumentException("Add the session the final feedback is from");
            }
            // The app keeps the final feedback on the case's last session, whatever number the box says.
            HealingSession last = sessions.get(sessions.size() - 1);
            LocalDate date = date("final.date", "The date of the final feedback");
            add(last, FeedbackType.FINAL, text, date == null ? last.getSessionDate() : date);
        }
    }

    private static void add(HealingSession session, FeedbackType type, String text, LocalDate date) {
        session.getQualitativeFeedbacks().add(QualitativeFeedback.builder().healingSession(session)
                .feedbackType(type).feedbackText(text).healingDate(date).source(FeedbackSource.MANUAL).build());
    }

    private HealingSession sessionFor(List<HealingSession> sessions, String field, String what) {
        Integer number = integer(field, "The healing number of " + what, 1, 9999);
        if (number == null) {
            throw new IllegalArgumentException("Pick which healing " + what + " is from");
        }
        return sessions.stream().filter(s -> s.getSessionNumber().equals(number)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException(
                        "Healing " + number + ", given for " + what + ", isn't in the sessions"));
    }

    /**
     * Closed or continued when the closing page says which and nothing the app asks for at closing is missing;
     * otherwise the case stays active for the healer to finish.
     */
    private void closing(HealingCase target, List<HealingSession> sessions, boolean hasProtocol, String healerName) {
        Boolean continued = yesNo("closing.continued");
        String comments = text("closing.comments", "Closing comments", TextLimits.CLOSURE_COMMENTS);
        LocalDate lastFeedback = date("closing.lastFeedbackDate", "The last feedback date");
        boolean complete = continued != null && !sessions.isEmpty() && hasProtocol;
        target.setStatus(!complete ? CaseStatus.ACTIVE : continued ? CaseStatus.CONTINUED : CaseStatus.CLOSED);
        if (complete || comments != null) {
            target.setClosure(CaseClosure.builder().healingCase(target)
                    .closureDate(sessions.stream().map(HealingSession::getSessionDate).max(LocalDate::compareTo)
                            .orElse(null))
                    .healingCount(sessions.stream().mapToInt(HealingSession::getSessionNumber).max().orElse(0))
                    .additionalComments(comments)
                    .isHealingContinued(continued)
                    .lastFeedbackDate(lastFeedback)
                    .healerSignature(healerName)
                    .closedBy(target.getHealerId())
                    .build());
        }
    }

    // --- Reading values ---

    private String get(String field) {
        String value = values.get(field);
        return isBlank(value) ? null : value.strip();
    }

    private String require(String field, String label, int max) {
        String value = text(field, label, max);
        if (value == null) {
            throw new IllegalArgumentException(label + " is required");
        }
        return value;
    }

    private String text(String field, String label, int max) {
        return limit(get(field), label, max);
    }

    private static String limit(String value, String label, int max) {
        if (value != null && value.length() > max) {
            throw new IllegalArgumentException(
                    label + " can be at most " + max + " characters (it has " + value.length() + ")");
        }
        return isBlank(value) ? null : value;
    }

    private LocalDate date(String field, String label) {
        String value = get(field);
        if (value == null) {
            return null;
        }
        LocalDate date;
        try {
            date = LocalDate.parse(value);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException(label + " isn't a date");
        }
        if (date.isAfter(DeclarationDates.today())) {
            throw new IllegalArgumentException(label + " can't be in the future");
        }
        return date;
    }

    private Integer integer(String field, String label, int min, int max) {
        String value = get(field);
        if (value == null) {
            return null;
        }
        if (!value.matches("\\d{1,5}") || Integer.parseInt(value) < min || Integer.parseInt(value) > max) {
            throw new IllegalArgumentException(label + " must be a number from " + min + " to " + max);
        }
        return Integer.valueOf(value);
    }

    private Boolean yesNo(String field) {
        String value = get(field);
        return value == null ? null : "yes".equalsIgnoreCase(value) ? Boolean.TRUE
                : "no".equalsIgnoreCase(value) ? Boolean.FALSE : null;
    }

    private <E extends Enum<E>> E choice(String field, Class<E> type) {
        String value = get(field);
        return value == null ? null : Arrays.stream(type.getEnumConstants())
                .filter(e -> e.name().equalsIgnoreCase(value)).findFirst().orElse(null);
    }

    /** The numbers in use for {@code kind}, in order: {@code session.3.date} gives 3. */
    private List<Integer> numbers(String kind) {
        return values.keySet().stream().map(NUMBERED::matcher).filter(Matcher::matches)
                .filter(m -> m.group(1).equals(kind)).map(m -> Integer.valueOf(m.group(2))).distinct().sorted()
                .toList();
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
