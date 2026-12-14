# Flow: Patient registration and records

## Trigger

- A healer adds a patient (`POST /api/v1/patients`) or registers a patient together with a first case and signed
  declaration (`POST /api/v1/patients/register`).
- A healer makes a self-registration link (`GET /api/v1/patients/generate-link`); the patient opens it, the UI calls
  `POST /api/v1/auth/init-session`. The patient fills in personal details, medical history, health details and, last,
  the declaration. Only on signing it does the UI call `POST /api/v1/patients/self-register`, `POST /api/v1/cases`,
  `PATCH /api/v1/cases/self-service` and `POST /api/v1/auth/clear-patient-session`, in that order.
- A healer moves a patient to trash (`DELETE /api/v1/patients/{id}`) or restores one; a nightly job erases
  patients whose trash retention has passed.

## Steps

Healer-entered patient:

1. `PatientService.create` saves the patient under the signed-in healer
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#create`).
2. `PatientService.register` requires the healer to confirm the patient's consent, saves the patient, checks the
   declaration's patient signature equals the patient's first and last name, creates the case as `LOCKED` and
   copies the medical history into a case snapshot
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`,
   `app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java#create`).

Self-registration through a link:

3. `PatientService.generateLink` stores a `RegistrationLink` for the healer, open for 48 hours, and returns
   `<baseUrl>/self-register/<healerId>/<uuid>`
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#generateLink`).
4. `AuthService.initSessionForSelfReg` checks the link and sets a `selfRegToken` cookie carrying the link owner
   and the link uuid (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#initSessionForSelfReg`).
5. `PatientService.selfRegister` requires an open link behind the session, saves the patient (the tenant listener
   fills in the link owner as healer) and records the patient on the link; if the link closed meanwhile the save
   is rolled back (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#selfRegister`).
6. `CaseService.create` for a patient session again requires the open link, allows only the first case of the
   patient registered through it, marks the link USED (only one request can) and swaps the session for a
   patient-case cookie. On a failed declaration step it removes the half-registered patient in its own
   transaction (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#create`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#discardUnclaimedSelfRegistered`).
7. The UI then sends the health details to the still `LOCKED` case through `/api/v1/cases/self-service`; if that
   call fails it is retried on its own, without creating another patient or case. Healers cannot use the case until
   they unlock it (see `docs/flows/healing-case.md`).

Trash and purge:

8. `PatientService.softDelete` checks ownership and moves the patient and their cases to trash
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java#moveToTrash`). Listing
   the trash and restoring are for super admins only; `restore` brings back the patient and their cases
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java#restore`).
9. `PatientPurgeScheduler` runs nightly (default 02:30) and `PatientTrashService.purgeExpired` erases every patient
   trashed before the retention cutoff, one at a time
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientPurgeScheduler.java#purge`).
10. `RecordPurger.purgePatient` deletes the medical history, cases and their review submissions, the patient and
    their audit rows, then deletes the stored PDF and review files after commit
    (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java#purgePatient`).

End-to-end test cleanup (hidden from the API documentation, not used by the UI):

11. `DELETE /api/v1/internal/e2e/patients/{patientIdOrPatientCode}` skips the trash and erases the patient through
    the same `RecordPurger.purgePatient`, only when the patient belongs to the configured test healer
    (`app.e2e.test-healer-id`) and is named `E2E Patient-...`
    (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/E2eTestDataService.java#delete`). A UUID is read
    as a patient id, anything else as a patient code. It answers 204, or an empty 404 for every refusal. The
    end-to-end run calls it after a pass; the owner calls it by hand for a patient a failed run kept. Who may call
    it: `docs/flows/auth-and-onboarding.md`.

## Components

- patient: `PatientController`, `PatientService`, `PatientTrashService`, `PatientPurgeScheduler`, `RecordPurger`,
  `E2eTestDataController`, `E2eTestDataService`.
- auth: `AuthService.initSessionForSelfReg` (patient session cookie).
- healing: `CaseService.create` (first case and declaration).
- common: `TenantEntityListener` (sets `healerId` on save), `TenantInterceptor`.
- ui: `ui/src/pages/Registration.tsx`, `ui/src/pages/Patients.tsx`, `ui/src/pages/PatientEdit.tsx`,
  `ui/src/pages/PatientHealthStep.tsx`.

## Data

- Writes `patient`, `patient_medical_history`, `healing_case`, `declaration`, `case_medical_snapshot`.
- Writes and updates `registration_link` (status, expiry, registered patient).
- Purge deletes from the patient's tables, their `_aud` history, review tables and R2 objects (PDFs, review copies).

## Failure paths

- Healer did not confirm consent: "Please confirm that you have the patient's consent to fill in their details".
- Declaration signature does not match the patient's name: "Signature mismatch in declaration".
- Link expired, already used, or session not opened from a registration link: 403 "This registration link has
  expired or has already been used".
- A patient session trying to open a case for another healer's patient or a second case: 404 (Patient not found).
- The patient already has a LOCKED or DRAFT case with this healer: "Draft already exists for this patient".
- Restore or trash listing by anyone but a super admin: 403.
- Purge of one patient fails: logged, the others continue, retried the next night.

## Diagram

```mermaid
sequenceDiagram
    participant Healer as Healer UI
    participant Patient as Patient UI
    participant API as PatientController / AuthController / CaseController
    participant DB as Postgres
    Healer->>API: GET /patients/generate-link
    API->>DB: insert registration_link (48 h)
    API-->>Healer: link
    Patient->>API: POST /auth/init-session (uuid, healerId)
    API-->>Patient: selfRegToken cookie
    Note over Patient: details, history, health details, then the declaration
    Patient->>API: POST /patients/self-register
    API->>DB: insert patient, record it on the link
    Patient->>API: POST /cases (declaration)
    API->>DB: insert healing_case (LOCKED) + declaration
    API-->>Patient: case + patient-case cookie
    Patient->>API: PATCH /cases/self-service (health details)
    Patient->>API: POST /auth/clear-patient-session
```
