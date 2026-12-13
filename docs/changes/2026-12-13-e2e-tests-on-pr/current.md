# Current behaviour

cph has no end-to-end tests, no browser test tool and no workflow that talks to a deployed environment after
the deploy itself. This document covers what a pull request runs today, how releases are deployed, and the
parts of the live app the first journey (sign in, register a patient, see the patient in the list) crosses.
Graph used: `graphify update .` on the worktree (10,881 nodes), then `graphify explain` on
`PatientTrashService` and `graphify query` on `PatientService` and on the deploy workflow. The graph does not
index the workflow files and gave little beyond class outlines, so every statement below was checked in the
source.

## Entry points

- Pull request opened or updated -> `.github/workflows/ci.yml:5` (`on: push` to `main`, `pull_request` on any
  base, `workflow_dispatch`). Two jobs call shared workflows in `PranicDoc/infra`:
  - `backend` (`.github/workflows/ci.yml:15`): Gradle `test` in `app/`, with the GitHub Packages key
    (`use_gpr_key: true`, `secrets: inherit`, `.github/workflows/ci.yml:20`). No browser and no deployed
    environment is used.
  - `ui` (`.github/workflows/ci.yml:23`): Node 20 `npm ci`, `lint`, `test`, `build` in `ui/`.
- Releases and deploys are two steps, both started by hand. Release tags `main`'s latest commit `vX.Y.Z`
  (`.github/workflows/release.yml:3`). Deploy (`.github/workflows/deploy.yml:8`) takes a tag (empty = `main`'s
  latest commit), a target `vm` or `cloudrun` (`.github/workflows/deploy.yml:17`), described as "vm = prod,
  cloudrun = uat for now" (`.github/workflows/deploy.yml:20`), and the components (`both`, `backend`, `ui`,
  `.github/workflows/deploy.yml:24`). The UI can be deployed only to the VM (`.github/workflows/deploy.yml:41`).
  So today the full app (UI and API) runs only in production, at `app.healingark.in`; there is no UAT address that
  serves the UI yet.
- Deploy's jobs run in order: `check`, then `resolve`, which turns the tag into the commit `sha` and the
  `version` to deploy (`.github/workflows/deploy.yml:48`), then the image builds, then `deploy_vm`
  (`.github/workflows/deploy.yml:94`) or `deploy_cloudrun` (`.github/workflows/deploy.yml:113`). Both deploy jobs
  call shared workflows in `PranicDoc/infra`: the VM one waits for an "approve" comment on production and for the
  services' health checks, the Cloud Run one checks `/cph/actuator/health` (`.github/workflows/deploy.yml:126`).
  `deploy_vm` and `deploy_cloudrun` are the last jobs: nothing tests the environment after them, and no workflow
  reacts to a finished deploy.
- The journey the new test drives, as a healer meets it in the browser:
  - the sign-in form posts `/api/v1/auth/login` and goes to `/` (`ui/src/pages/Login.tsx:37`,
    `ui/src/pages/Login.tsx:50`);
  - protected routes `/patients` and `/registration` sit behind `ProtectedRoute` (`ui/src/App.tsx:75`,
    `ui/src/App.tsx:77`), in both the classic and the new view;
  - the patients list has a "New Patient" link to `/registration` (`ui/src/pages/Patients.tsx:545`). The new-view
    dashboard has another (`ui/src/ui-new/pages/NewDashboard.tsx:59`), but the list's link exists in both views.

## Code path

1. The UI calls the API under the relative base `/cph` with cookies (`ui/src/lib/axios.ts:4`), so the browser
   talks only to the one site address. In production the session cookies are `Secure` and `SameSite=None`
   (`app/server/src/main/resources/application-prod.yml:60`).
2. Sign-in: `AuthService.login` checks the email and BCrypt hash and sets the session cookies
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`). Sign-in is limited to 10
   tries a minute per email and per address (`app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:117`).
   There is no account lockout after failed tries.
3. Consent gate: for any role but ADMIN and SUPADM, `ProtectedRoute` asks `/api/v1/consents/outstanding`
   (`ui/src/components/ProtectedRoute.tsx:44`) and sends the user to `/legal-center` while the answer is
   non-empty or an error (`ui/src/components/ProtectedRoute.tsx:60`). The server counts a mandatory consent type
   as outstanding once it has a published policy version the healer has not accepted
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java:211`). In production,
   where policies are published, a healer must have accepted the current versions to reach the patient pages.
4. Permissions: a normal healer has the `Practitioner` role, with `PATIENT` CREATE, READ and UPDATE but not
   DELETE (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRole.java:55`). Registration needs
   `PATIENT:CREATE` (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:39`),
   the list `PATIENT:READ` (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:45`)
   and deleting a patient `PATIENT:DELETE`
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:69`). So a normal
   healer cannot delete a patient.
5. Registration by a healer: after the details and history steps, the declaration step fills the patient's
   signature with "first last" (`ui/src/pages/Registration.tsx:235`), posts `/api/v1/patients/register` and
   goes to `/patients` (`ui/src/pages/Registration.tsx:198`, `ui/src/pages/Registration.tsx:207`).
   `PatientService.register` refuses the request if the healer did not confirm the patient's consent, or if the
   signature does not match the name. It then saves the patient and a case
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:141`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:149`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:153`). The case starts
   `LOCKED` (`app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java:130`), so no credit is
   charged. Registration sends no email or WhatsApp message and calls no outside service
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`).
6. Validation that matters for made-up data: the phone must be 10 to 15 digits with an optional `+`, names are
   free text up to 50 characters, and the email must be well formed
   (`app/domain/src/main/java/com/pranicdoc/cph/patient/dto/PatientCreateRequest.java:20`). The database refuses
   a second patient with the same clinic, first name, last name and phone
   (`app/server/src/main/resources/db/migration/V11__add_contact_hash_for_unique_patient_check.sql:10`), so a
   fixed made-up patient could not be registered twice.
7. Patients list: `GET /api/v1/patients`. With nothing saved in the browser, the list is sorted newest case first
   (`ui/src/pages/Patients.tsx:67`). The page also asks creditService for the balance
   (`ui/src/pages/Patients.tsx:160`); in production that call reaches the real creditService.
8. Deleting a patient moves the patient and their cases to a trash; a super admin can restore them for 45 days,
   then a nightly job erases them (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:33`).

## Data touched

- Postgres in the target environment: `healer`, `user_role`, `rbac_role`, `role_permission` (sign-in and
  permission checks), `consent_type`, `policy_version`, `consent` (gate), `patient`, `patient_medical_history`,
  `healing_case`, `declaration`, `case_medical_snapshot` (registration), `audit_log`
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`).
- Redis in the target environment: the sign-in rate-limit buckets
  (`app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:117`).

## APIs and DTOs

- No API or DTO is added or changed. The journey uses `POST /api/v1/auth/login`,
  `GET /api/v1/consents/outstanding`, `POST /api/v1/patients/register`, `GET /api/v1/patients` and, from the list
  page, `POST /api/credits/account`
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:39`).

## Existing tests

- Backend: about 214 JUnit test classes. `@SpringBootTest` runs on H2 with Flyway switched off
  (`app/server/src/test/resources/application-test.yaml:4`, `app/server/src/test/resources/application-test.yaml:23`).
  `PatientService.register` has unit tests for its consent and signature rules
  (`app/patient/src/test/java/com/pranicdoc/cph/patient/service/PatientServiceTest.java:315`,
  `app/patient/src/test/java/com/pranicdoc/cph/patient/service/PatientServiceTest.java:325`).
- UI: about 129 Vitest files under `ui/src`, run by `vitest run` (`ui/package.json:12`) in jsdom
  (`ui/vite.config.ts:50`) with mocked HTTP. `ProtectedRoute` has its own test. `Login.tsx` has no page test,
  and `Registration.tsx` has tests for its form schemas only.
- Not covered anywhere: one journey through a real browser against a deployed environment, with its real proxy,
  cookies, consent records, database and cache.
