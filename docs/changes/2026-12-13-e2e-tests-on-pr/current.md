# Current behaviour

cph has no end-to-end tests, no browser test tool and no workflow that starts the application. This document
covers what a pull request runs today, and the parts of the app the first journey (sign in, register a
patient, see the patient in the list) will cross. Graph used: `graphify update .` on the worktree, then
`graphify explain` on `ProtectedRoute`, `outstandingConsents()` and `BaselineRoleSeeder`. Each answer was
then checked in the source.

## Entry points

- Pull request opened or updated -> `.github/workflows/ci.yml:5` (`on: push` to `main`, `pull_request` on any
  base, `workflow_dispatch`). Two jobs call shared workflows in `PranicDoc/infra`:
  - `backend` (`.github/workflows/ci.yml:15`): Gradle `test` in `app/`, with the GitHub Packages key
    (`use_gpr_key: true`, `secrets: inherit`, `.github/workflows/ci.yml:20`). No database, Redis or browser
    is started.
  - `ui` (`.github/workflows/ci.yml:23`): Node 20 `npm ci`, `lint`, `test`, `build` in `ui/`.
- No workflow runs the API together with the UI. Images are built only by `.github/workflows/deploy.yml:66`
  (backend, context `app`, GitHub Packages key) and `.github/workflows/deploy.yml:83` (UI, build args
  `GOOGLE_CLIENT_ID` and `VITE_NEW_VIEW` from repository variables).
- The journey the new test drives, as a healer meets it in the browser:
  - sign-in form posts `/api/v1/auth/login` and goes to `/` (`ui/src/pages/Login.tsx:37`,
    `ui/src/pages/Login.tsx:50`);
  - protected routes `/`, `/patients`, `/registration` sit behind `ProtectedRoute` (`ui/src/App.tsx:71`,
    `ui/src/App.tsx:75`, `ui/src/App.tsx:77`);
  - "New patient" leads to `/registration` from the new-view dashboard (`ui/src/ui-new/pages/NewDashboard.tsx:59`)
    and from the patients list (`ui/src/pages/Patients.tsx:545`).

## Code path

1. The UI calls the API under the relative base `/cph` with cookies (`ui/src/lib/axios.ts:4`). Only the Vite
   dev server proxies `/cph` to `localhost:9918` (`ui/vite.config.ts:43`). The production UI image is static
   nginx on port 8080 with no `/cph` route (`ui/nginx.conf:15`, `ui/nginx.conf:30`); in deployed environments a
   proxy outside this repository sends `/cph/` to the API.
2. The API listens on `${PORT:9918}` under context path `/cph` (`app/server/src/main/resources/application.yaml:105`,
   `app/server/src/main/resources/application.yaml:107`). `/actuator/health` needs no sign-in
   (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:89`), and the API image has
   `curl` (`app/Dockerfile:52`).
3. On start, Flyway applies `classpath:db/migration` to the configured datasource
   (`app/server/src/main/resources/application.yaml:52`); the latest script at the base commit is
   `app/server/src/main/resources/db/migration/V70__registration_link_registered_patient.sql:1`. Then
   `BaselineRoleSeeder` creates the `Practitioner` role if it is missing
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRoleSeeder.java:29`), with `PATIENT`
   CREATE/READ/UPDATE among its grants (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRole.java:55`).
4. No migration creates a healer. A fresh database has no account to sign in with. `POST /api/v1/bootstrap`
   is open (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:80`), but only
   while the database has no healer (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/BootstrapController.java:74`),
   and it always creates a `SUPADM` (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/BootstrapController.java:84`).
   A normal healer is created only by accepting an emailed invite token
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#acceptInvite`), which also
   calls creditService and assigns the Practitioner role. Passwords are BCrypt
   (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:182`).
5. Sign-in: `AuthService.login` checks the email and BCrypt hash and sets the `accessToken` and `refreshToken`
   cookies (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`). With no
   setting, cookies are not `Secure` and use `SameSite=Lax`
   (`app/common/src/main/java/com/pranicdoc/cph/common/security/CookieUtil.java:27`).
6. Consent gate: for any role but ADMIN and SUPADM, `ProtectedRoute` asks `/api/v1/consents/outstanding` and
   sends the user to `/legal-center` while the answer is non-empty or an error
   (`ui/src/components/ProtectedRoute.tsx:44`, `ui/src/components/ProtectedRoute.tsx:60`). The server skips a
   consent type that has no published policy version
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java:211`). Migrations add the
   four mandatory consent types (`app/server/src/main/resources/db/migration/V27__create_consent_type_table.sql:79`)
   but publish no policy version. So, on a fresh database, nothing is outstanding and the gate lets a new
   healer through.
7. View: the UI shows the new view unless it was built with `VITE_NEW_VIEW=off`
   (`ui/src/ui-version/storage.ts:16`, `ui/src/ui-version/UiVersionContext.tsx:44`). The healer's saved
   `ui_version` (default `CLASSIC`, `app/domain/src/main/java/com/pranicdoc/cph/auth/model/Healer.java:72`) is
   ignored.
8. Registration by a healer: after the details and history steps, the declaration step fills the patient's
   signature with "first last" (`ui/src/pages/Registration.tsx:235`), posts `/api/v1/patients/register` and
   goes to `/patients` (`ui/src/pages/Registration.tsx:198`, `ui/src/pages/Registration.tsx:207`). The
   endpoint needs `PATIENT:CREATE`
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:39`).
   `PatientService.register` refuses the request if the healer did not confirm the patient's consent, or if
   the signature does not match the name. It then saves the patient and a `LOCKED` case
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:141`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:149`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:153`). No creditService call
   is made.
9. Patients list: `GET /api/v1/patients` needs `PATIENT:READ`
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:45`). The page also
   asks creditService for the balance through `POST /api/credits/account` (`ui/src/pages/Patients.tsx:160`,
   `ui/src/hooks/useCreditAccount.ts:21`). If that call fails, no balance is shown and the list still renders.

## Data touched

- Postgres: `healer`, `user_role`, `rbac_role`, `role_permission` (sign-in and permission checks),
  `consent_type`, `policy_version`, `consent` (gate), `patient`, `patient_medical_history`, `healing_case`,
  `declaration`, `case_medical_snapshot` (registration), `audit_log`.
- Redis: rate-limit buckets. Redis is used unless `app.ratelimit.enabled=false`, at `spring.data.redis.host`
  (`app/common/src/main/java/com/pranicdoc/cph/common/config/RateLimitConfig.java:42`,
  `app/common/src/main/java/com/pranicdoc/cph/common/config/RateLimitConfig.java:48`). Also review-event
  fan-out (on by default, `app/server/src/main/resources/application.yaml:137`) and the second-level cache.

## APIs and DTOs

- No API or DTO is added or changed. The journey uses `POST /api/v1/auth/login`,
  `GET /api/v1/consents/outstanding`, `POST /api/v1/patients/register`, `GET /api/v1/patients` and, from the
  list page, `POST /api/credits/account`.
- Settings the stack has to supply, because they have no default: `app.jwt.secret`, `app.feedback.url`,
  `app.invite.url`, `credit-service.base-url`, `credit-service.api-key`, the Google client id, the mail host
  and username, and the datasource. The `localdev` profile hard-codes a local Postgres password and a local
  creditService (`app/server/src/main/resources/application-localdev.yml:3`). The `prod` profile expects
  PgBouncer and real SMTP (`app/server/src/main/resources/application-prod.yml:11`).
- Outside services that are off by default: Kafka (`app/server/src/main/resources/application.yaml:7`,
  `app/server/src/main/resources/application.yaml:142`), feature flags without an FME key
  (`app/server/src/main/resources/application.yaml:189`), the Razorpay webhook without a secret
  (`app/server/src/main/resources/application.yaml:206`), and internal endpoints without a key
  (`app/server/src/main/resources/application.yaml:174`). WhatsApp falls back to placeholder credentials
  (`app/server/src/main/resources/application.yaml:155`). R2 storage takes its endpoint from settings
  (`app/server/src/main/resources/application.yaml:176`).

## Existing tests

- Backend: about 214 JUnit test classes. `@SpringBootTest` runs on H2 with Flyway switched off and the schema
  built by Hibernate (`app/server/src/test/resources/application-test.yaml:4`,
  `app/server/src/test/resources/application-test.yaml:23`). So no test applies the real Flyway scripts to
  PostgreSQL, and no test uses Redis. `PatientService.register` has unit tests for its consent and signature
  rules (`app/patient/src/test/java/com/pranicdoc/cph/patient/service/PatientServiceTest.java:315`,
  `app/patient/src/test/java/com/pranicdoc/cph/patient/service/PatientServiceTest.java:325`).
- UI: about 129 Vitest files under `ui/src`, run by `vitest run` (`ui/package.json:12`) in jsdom
  (`ui/vite.config.ts:50`) with mocked HTTP. `ProtectedRoute` has its own test. `Login.tsx` has no page test,
  and `Registration.tsx` has tests for its form schemas only.
- Not covered anywhere: one journey through a real browser, the real UI build, the API image, PostgreSQL
  with Flyway, and Redis together.
