# Plan

Run: 2026-12-13-e2e-tests-on-pr. Plans revision 3 of the approved change docs: end-to-end tests run as the last
job of the Deploy workflow, after a successful deploy to the target's environment, and by hand. Never on pull
requests. No owner note was given.

Revised after the plan check (`plan-check.md`, commit `753c880`): the failure artifact now holds only `.png` files
(Task 6, steps 9, 11 and 12), `PLAYWRIGHT_NO_COPY_PROMPT=1` is set on the test run, a local failing run checks the
artifact's contents for AC3 and AC6, the AC9/AC10 grep names the `patient@email.com` placeholder as an expected
hit, and the AC5 dry run covers the "no end-to-end tests" step.

Ground rules for the builder:

- Touch only the files listed below. No change under `app/`, `ui/`, `.github/workflows/ci.yml`,
  `.github/workflows/release.yml`, `factory.config.yml` or `.factory/`.
- Keep each file inside its line budget (see Size). The `pr-size` gate counts every file below except
  `e2e/package-lock.json` and `docs/**` against 400 lines; `e2e/**` is not a test path for the gate.
- Never put a real email address, password, host or credential in any file. The only hosts allowed in
  `e2e/` and the two workflows are `app.healingark.in` and `app-uat.healingark.in` (the npm registry URLs inside
  `e2e/package-lock.json` are install sources, not targets, and are fine).
- The journey cannot run locally (it needs the secrets and writes to the live site). Do not try to run it with
  real credentials. Verify with the local checks in "Tests per acceptance criterion".

## Slice 1: e2e package (tests, data, summary)

Adds the root `e2e/` Node package. Nothing runs it yet, so it can be reviewed and merged on its own; the UI and
backend builds are untouched.

### Task 1: package skeleton

- Criteria: AC11, AC12, AC8
- Files: `e2e/package.json` (new), `e2e/package-lock.json` (new), `e2e/.gitignore` (new)
- Steps:
  1. Find the current Playwright version: `npm view @playwright/test version`. Pin it exactly (no `^`).
  2. `e2e/package.json`, about 14 lines:
     - `"name": "cph-e2e"`, `"private": true`, `"type": "module"`, `"engines": { "node": ">=20" }`;
     - scripts: `"test": "playwright test"`, `"test:summary": "node --test scripts/summary.test.mjs"`
       (name the file explicitly; Node 20 and Node 23 treat a bare directory argument differently);
     - `"devDependencies": { "@playwright/test": "<exact version>" }`. No other dependency: no database,
       HTTP, YAML or mail client.
  3. Generate the lock file with `npm install --prefix e2e` (from the repo root). Commit it.
  4. `e2e/.gitignore`: `node_modules/`, `test-results/`, `playwright-report/`.
  5. Do not edit `ui/package.json`, `ui/package-lock.json` or the root `.gitignore`.

### Task 2: Playwright settings

- Criteria: AC1, AC5, AC6, AC8
- Files: `e2e/playwright.config.ts` (new)
- Steps: `defineConfig` from `@playwright/test`, about 25 lines:
  - `testDir: './tests'`, `forbidOnly: true`, `retries: 0` (a retry would register a second patient),
    `workers: 1`, `fullyParallel: false`;
  - `timeout: 180_000` per test, `expect: { timeout: 20_000 }` (live writes take several seconds);
  - `reporter: [['list'], ['github'], ['json', { outputFile: 'playwright-report/results.json' }]]`. The JSON file
    must not be inside `test-results/` (that folder is the failure artifact);
  - `use: { baseURL: process.env.E2E_BASE_URL, trace: 'off', video: 'off', screenshot: 'off' }`. No other
    address anywhere in the file;
  - one project: `{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }`. Its 1280 px wide viewport shows
    the patients table (`hidden md:block`, `ui/src/pages/Patients.tsx`), not the mobile cards.
  - Do not set `webServer`, `globalSetup` or `passWithNoTests`. Playwright already exits non-zero when it finds
    no tests.

### Task 3: made-up test data and credentials

- Criteria: AC3, AC4, AC9, AC10
- Files: `e2e/fixtures/test-data.ts` (new)
- Steps: about 30 lines, two exports:
  - `credentials(): { username: string; password: string }` reads `process.env.E2E_USERNAME` and
    `process.env.E2E_PASSWORD` and throws `new Error('E2E_USERNAME is not set')` (or `E2E_PASSWORD`) when either
    is empty. It is a function, called inside the test, so `npx playwright test --list` works without secrets.
    It never logs or returns anything else.
  - `makePatient()` returns the made-up patient. The suffix is
    `` `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}` `` when `GITHUB_RUN_ID` is set, else
    `` `local-${Date.now()}` ``. Values (keep them exactly; they match the form and API rules in
    `ui/src/pages/schemas/RegistrationSchemas.ts` and
    `app/domain/src/main/java/com/pranicdoc/cph/patient/dto/PatientCreateRequest.java`):
    - `firstName: 'E2E'`, `lastName: 'Patient-' + suffix` (at most 50 characters);
    - `dob: '01/01/1990'` (typed into the `DD/MM/YYYY` field);
    - `gender: 'Female'`;
    - `contact: '+910000000000'` (no Indian mobile number starts with 0);
    - `email: 'e2e.patient@example.com'`;
    - `generalHealth: 'Good'`, `diet: 'Vegetarian'`, `exercise: 'Walking'`, `exerciseFrequency: 'Weekly'`.
  - A short comment says every value is made up and the phone and email cannot reach a person.

### Task 4: the first journey

- Criteria: AC1, AC4, AC5, AC6, AC9
- Files: `e2e/tests/register-patient.spec.ts` (new)
- Steps: one test, `test('healer registers a patient and sees them in the list', ...)`, about 75 lines, in four
  `test.step`s named exactly `sign in`, `open registration`, `submit registration`, `see patient in list`.
  Selectors come from the UI source; labels are not bound to inputs, so use placeholders and roles as below.
  1. **sign in**
     - `page.goto('/login')`; fill `getByPlaceholder('Enter your email')` and
       `getByPlaceholder('Enter your password')` from `credentials()` (`ui/src/pages/schemas/AuthSchema.ts`).
     - Before clicking, start
       `page.waitForResponse(r => r.url().includes('/api/v1/consents/outstanding'))`.
     - Click `getByRole('button', { name: 'Sign in', exact: true })`.
     - `await expect(page, 'sign-in was refused').not.toHaveURL(/\/login/)`.
     - Await the consents response; `expect(res.ok(), 'consent check failed: the healer is sent to /legal-center')`
       `.toBe(true)` and `expect(await res.json(), 'outstanding consents: the healer is sent to /legal-center')`
       `.toEqual([])` (`ui/src/components/ProtectedRoute.tsx`: an error or a non-empty list redirects).
  2. **open registration**
     - `page.goto('/patients')`; `await expect(page).toHaveURL(/\/patients$/)`.
     - Click `getByRole('link', { name: 'New Patient' })` (`ui/src/pages/Patients.tsx`, the list header; exists
       in both views); `await expect(page).toHaveURL(/\/registration$/)`.
  3. **submit registration** (`ui/src/pages/Registration.tsx`)
     - Page 1: fill placeholders `Enter first name`, `Enter last name`, `DD/MM/YYYY` (dob),
       `+91 9876543210` (contact), `patient@email.com` (email); pick Gender with the helper below; click
       `getByRole('button', { name: 'Save & Next' })`.
     - Page 2: pick `General Health`, `Diet`, `Exercise Frequency` with the helper; for `Exercise Type` open its
       combobox with the helper's locator, click `getByRole('option', { name: 'Walking', exact: true })`, then
       `page.keyboard.press('Escape')` to close the multi-select; click `Save & Next`.
     - Page 3: `.check()` four checkboxes by role and name: `/got the consent from the patient/`,
       `/not meant to replace conventional medicine/`, `/release the person or organizations/`, `/testimonial/`.
       Leave the auto-filled signature and the declaration date alone.
     - Start `page.waitForResponse(r => r.url().includes('/api/v1/patients/register') && r.request().method() === 'POST')`,
       click `getByRole('button', { name: /^(Complete Registration|Sign & continue)$/ })` (classic and new view),
       then `expect(res.ok(), 'registration was refused').toBe(true)`.
     - Helper in the same file (Radix selects and the multi-select trigger both have role `combobox`; the label
       is a `[data-slot="label"]` element in the same wrapper div):
       ```ts
       const field = (page: Page, label: string) =>
         page.locator('div')
           .filter({ has: page.locator('[data-slot="label"]', { hasText: label }) })
           .filter({ has: page.getByRole('combobox') })
           .last();
       async function pick(page: Page, label: string, option: string) {
         await field(page, label).getByRole('combobox').click();
         await page.getByRole('option', { name: option, exact: true }).click();
       }
       ```
  4. **see patient in list**
     - `await expect(page).toHaveURL(/\/patients$/)`.
     - `await expect(page.getByRole('row').filter({ hasText: p.firstName }).filter({ hasText: p.lastName }))`
       `.toBeVisible()`.
  - Failure screenshot (AC6), in the same file:
    ```ts
    test.afterEach(async ({ page }, testInfo) => {
      if (testInfo.status === testInfo.expectedStatus) return;
      const path = testInfo.outputPath('failure.png');
      await page.screenshot({ path, fullPage: true, maskColor: '#000',
        mask: [page.getByPlaceholder('Enter your email'), page.getByText(process.env.E2E_USERNAME || '\u0000')] });
      await testInfo.attach('failure screenshot', { path, contentType: 'image/png' });
    });
    ```
    The second mask blacks out the username wherever the page shows it; the `'\u0000'` fallback matches nothing
    when the variable is unset.
  - No `test.only`, `test.skip`, `test.fixme`, `console.log` of credentials, cleanup or API calls outside the
    browser page.

### Task 5: feature/regression summary (test first)

- Criteria: AC5, AC6, AC7
- Files: `e2e/scripts/summary.test.mjs` (new), `e2e/scripts/summary.mjs` (new)
- Steps:
  1. Write `e2e/scripts/summary.test.mjs` first (`node:test`, `node:assert/strict`, about 45 lines), importing
     `summarize` from `./summary.mjs`. Fake reports use Playwright's JSON shape:
     `{ suites: [{ file, specs: [{ title, file, tests: [{ status, results: [{ error, steps }] }] }], suites: [] }], errors: [] }`.
     Tests:
     - `splits tests into feature and regression by file`: specs in `a.spec.ts` and `b.spec.ts`, feature list
       `['e2e/tests/a.spec.ts']` (git paths) -> the feature table holds the `a` test, regression the `b` test,
       `ok === true`.
     - `shows none for an empty set`: feature list `[]` -> the feature section reads `none`, every test is under
       regression, `ok === true`.
     - `fails and names the failed step`: a test with `status: 'unexpected'` and steps
       `[{ title: 'sign in' }, { title: 'submit registration', error: { message: 'boom' } }]` -> `ok === false`,
       the markdown contains `submit registration` and `boom`.
     - `fails when the report is missing or lists no tests`: `summarize(null, [])`,
       `summarize({ suites: [], errors: [] }, [])` and a report with a non-empty top-level `errors` -> each
       `ok === false` with a plain message (`no results file`, `no tests ran`).
     Run `npm --prefix e2e run test:summary`; it must fail (module missing).
  2. Write `e2e/scripts/summary.mjs` (Node built-ins only, about 65 lines):
     - `export function summarize(report, featureFiles)` returns `{ ok, markdown }`:
       - collect every spec recursively from `report.suites` (nested `suites` too); one row per test:
         title, file, result `passed` when `status === 'expected'`, else `failed` (`unexpected`, `flaky`) or
         `skipped`;
       - file matching: normalise `\` to `/`; strip a leading `e2e/tests/` from the git paths; a test is feature
         when its normalised `file` equals one of them, else regression;
       - markdown: heading `End-to-end results`, then `### Feature (N passed, M failed)` and
         `### Regression (N passed, M failed)`, each a `| Test | File | Result |` table or the word `none`;
       - for each non-passed test, a `### Failures` list item: test title, file, the failed step (depth-first,
         the first step in the last result's `steps` with an `error`) and the first line of
         `result.error.message` with ANSI codes removed (`/\u001b\[[0-9;]*m/g`);
       - `ok` is false when the report is `null`, has top-level `errors`, lists no tests, or any test is not
         passed (skipped counts as not passed: no "passed because none ran").
     - CLI part, run only when executed directly
       (`import.meta.url === pathToFileURL(process.argv[1]).href`): read the report from
       `process.env.E2E_REPORT || 'playwright-report/results.json'` (missing file -> `null`), read the feature
       list from the file named by `E2E_FEATURE_FILES` (missing or empty -> `[]`, one path per line), append the
       markdown to `process.env.GITHUB_STEP_SUMMARY` when set, also print it to stdout, and
       `process.exit(ok ? 0 : 1)`. Never read or print `E2E_USERNAME` or `E2E_PASSWORD`.
  3. Run `npm --prefix e2e run test:summary` until all four tests pass.

## Slice 2: run after each deploy, and docs

Wires the package into the Deploy workflow and documents the decision. Needs slice 1.

### Task 6: the E2E reusable workflow

- Criteria: AC1, AC2, AC3, AC5, AC6, AC7, AC8, AC12
- Files: `.github/workflows/e2e.yml` (new)
- Steps: about 100 lines.
  - `name: E2E`. `on:` has exactly two keys: `workflow_call` (inputs `ref`, `version`, `environment`, all
    `type: string`, `required: false`, `default: ""`; secrets `E2E_USERNAME` and `E2E_PASSWORD`, both
    `required: false`) and `workflow_dispatch` (no inputs). No `pull_request`, `pull_request_target`, `push` or
    `schedule`.
  - Top-level `permissions: contents: read`.
  - One job `e2e`: `runs-on: ubuntu-latest`, `timeout-minutes: 15`,
    `concurrency: { group: e2e-${{ vars.E2E_BASE_URL }} }` (no `cancel-in-progress`). No `continue-on-error`
    anywhere. Inputs reach shell scripts only through `env:` (`IN_REF: ${{ inputs.ref }}` and so on), never
    `${{ }}` inside `run:`. Note: inside a called workflow `github.event_name` is the caller's event, so "called
    by Deploy" is detected by `IN_REF` being non-empty.
  - Steps in this order:
    1. `Check target and credentials` (before checkout). env: `E2E_BASE_URL: ${{ vars.E2E_BASE_URL }}`,
       `E2E_USERNAME: ${{ secrets.E2E_USERNAME }}`, `E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}`. A `case` on
       `$E2E_BASE_URL`: exactly `https://app.healingark.in` or `https://app-uat.healingark.in` passes; empty ->
       `::error::repository variable E2E_BASE_URL is not set`; anything else ->
       `::error::E2E_BASE_URL must be https://app.healingark.in or https://app-uat.healingark.in`; then
       `[ -n "$E2E_USERNAME" ] || { echo "::error::secret E2E_USERNAME is not set"; exit 1; }` and the same for
       `E2E_PASSWORD`. Never echo the secret values.
    2. `actions/checkout@v4` with `ref: ${{ inputs.ref || github.sha }}`, `fetch-depth: 0`, `fetch-tags: true`,
       `persist-credentials: false`.
    3. `Check the version has end-to-end tests`: `[ -d e2e/tests ] || { echo "::error::the deployed version has no
       end-to-end tests"; exit 1; }`.
    4. `actions/setup-node@v4` with `node-version: 20`.
    5. `Show target and version`: prints `Target: $E2E_BASE_URL`; when `IN_REF` is set,
       `Deployed version: $IN_VERSION ($IN_ENVIRONMENT, commit $IN_REF)`, else `Run by hand at commit $GITHUB_SHA`;
       then `node --version`.
    6. `List feature test files`, `id: feature`: writes `$RUNNER_TEMP/feature-files.txt` (empty by default). When
       `IN_REF` is set: `if prev=$(git describe --tags --abbrev=0 --match 'v[0-9]*' "$IN_REF^" 2>/dev/null); then
       git diff --name-only --diff-filter=AMR "$prev" "$IN_REF" -- e2e/tests; else git ls-files e2e/tests; fi`
       into the file. Print the release it compared against (or "no earlier release" / "run by hand") and the
       list.
    7. `npm ci`, `working-directory: e2e`.
    8. `npx playwright install --with-deps chromium`, `working-directory: e2e`.
    9. `Run end-to-end tests`: `npx playwright test`, `working-directory: e2e`, env `E2E_BASE_URL`
       (from `vars`), `E2E_USERNAME`, `E2E_PASSWORD` (from `secrets`) and `PLAYWRIGHT_NO_COPY_PROMPT: "1"` (stops
       Playwright writing the unmasked page snapshot, which holds the filled sign-in fields, into
       `error-context.md`). Only steps 1 and 9 get the secrets.
    10. `Summary`: `if: always() && steps.feature.outcome == 'success'`, `node scripts/summary.mjs`,
        `working-directory: e2e`, env `E2E_FEATURE_FILES: ${{ runner.temp }}/feature-files.txt`.
    11. `Keep only screenshots`: `if: failure() && steps.feature.outcome == 'success'`. Playwright writes
        `error-context.md` (error, call log, test source, possibly the filled fields) and `.last-run.json` into
        `test-results/` whatever the `use` settings say, and the repository is public, so delete everything but
        the masked `.png` files before the upload. The `run:` block, exactly:
        ```bash
        [ -d e2e/test-results ] || exit 0
        find e2e/test-results -type f ! -name '*.png' -delete
        echo "Files kept for the artifact:"
        find e2e/test-results -type f
        ```
    12. `actions/upload-artifact@v4`: `if: failure() && steps.feature.outcome == 'success'`,
        `name: e2e-failure-screenshots`, `path: e2e/test-results/**/*.png` (only screenshots, even if step 11
        missed a file), `retention-days: 7`, `if-no-files-found: ignore`. Do not upload `playwright-report/`
        (its `results.json` holds the full error text).

### Task 7: the e2e job at the end of Deploy

- Criteria: AC1, AC2, AC3, AC5, AC8
- Files: `.github/workflows/deploy.yml` (edit: append one job; change nothing else)
- Steps: append after `deploy_cloudrun`, about 20 lines:
  ```yaml
  # Last: the end-to-end tests of the deployed commit, against E2E_BASE_URL, after a successful deploy to
  # that URL's environment (app-uat = uat, otherwise prod). A failure turns this run red; the deploy stays live.
  e2e:
    needs: [resolve, deploy_vm, deploy_cloudrun]
    if: >-
      always() && needs.resolve.result == 'success'
      && (needs.deploy_vm.result == 'success' || needs.deploy_cloudrun.result == 'success')
      && inputs.environment == (vars.E2E_BASE_URL == 'https://app-uat.healingark.in' && 'uat' || 'prod')
    permissions:
      contents: read
    uses: ./.github/workflows/e2e.yml
    with:
      ref: ${{ needs.resolve.outputs.sha }}
      version: ${{ needs.resolve.outputs.version }}
      environment: ${{ inputs.environment }}
    secrets:
      E2E_USERNAME: ${{ secrets.E2E_USERNAME }}
      E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}
  ```
  `always()` is needed because `deploy_vm` itself runs under `always()` when one build is skipped
  (`.github/workflows/deploy.yml`, `deploy_vm.if`). Never `secrets: inherit` on this job.

### Task 8: living docs and ADR

- Criteria: none directly (required by `architecture_paths` and `change.md`'s ADR section)
- Files: `docs/architecture.md` (edit), `docs/adr/0001-end-to-end-tests-after-deploy.md` (new; `docs/adr/` does
  not exist yet)
- Steps:
  - `docs/architecture.md`, Components table, `deploy` row: responsibility becomes "Cloud Run deploy scripts; CI,
    release and deploy workflows; the E2E workflow, whose Playwright tests (`e2e/`) run as the last Deploy job
    after a successful deploy to the target environment, or by hand"; Where becomes
    `` `deploy/`, `.github/workflows/`, `e2e/` ``.
  - `docs/architecture.md`, External dependencies: add a bullet "Deployed environment under test
    (`E2E_BASE_URL`: `https://app.healingark.in` now, `https://app-uat.healingark.in` once UAT exists): after each
    successful deploy to it, the Deploy run's `e2e` job signs in as a dedicated test healer (secrets
    `E2E_USERNAME`, `E2E_PASSWORD`), registers a made-up patient and checks the patients list. Down, blocked or
    journey broken: the `e2e` job and the Deploy run fail; the deployed version stays live."
  - ADR, about 30 lines: title "ADR 0001: End-to-end tests run after each deploy", `Status: Accepted (2026-12-13)`,
    then `## Context` (no end-to-end coverage; nothing checks an environment after a deploy; UAT to come),
    `## Decision` (the decision text in `change.md`, section ADR: Playwright in root `e2e/`, last Deploy job via
    `workflow_call`, deployed commit's tests, target from `E2E_BASE_URL` with an allow-list, test healer
    credentials from secrets passed by name, also by hand, never on pull requests; live-data rules: unique made-up
    patient per run, `retries: 0`, no traces or video, masked failure screenshots kept 7 days),
    `## Consequences` (a red Deploy run can mean "deployed, journey broken"; test patients accumulate in the test
    account; publishing a policy version needs the test account to accept it; a deploy of a pre-e2e version fails
    its `e2e` job; every later journey card follows these rules).

## Tests per acceptance criterion

Local checks the builder runs before committing each slice. `O`-rows are run by the owner after merge (the
builder cannot push, run workflows or set repository settings); the approved test strategy (`impact.md`) says so.

| AC | Test | What it proves |
|---|---|---|
| AC1 | `actionlint .github/workflows/e2e.yml .github/workflows/deploy.yml` (actionlint is installed) | Both workflows parse; the `e2e` job's `needs`, `if` and `uses` are valid |
| AC1 | Read check: `e2e.yml` `on:` has only `workflow_call` and `workflow_dispatch`; `deploy.yml` `e2e` job `needs: [resolve, deploy_vm, deploy_cloudrun]`, `if` as in Task 7, `ref: needs.resolve.outputs.sha`; `git diff <base> -- .github/workflows/ci.yml .github/workflows/release.yml` is empty | Runs only after a successful deploy to the target's environment or by hand, at the deployed commit; pull requests and pushes unchanged |
| AC1, AC4 | `cd e2e && npx playwright test --list` (no secrets set) | Lists exactly `register-patient.spec.ts › healer registers a patient and sees them in the list`; config and test compile |
| AC2 | Dry run of the `Check target and credentials` step: copy its `run:` block to a scratch file outside the repo and run it in Git Bash with `E2E_BASE_URL` unset, `=https://example.org`, `=https://app.healingark.in` (credentials set to dummy values); delete the scratch file | Unset and wrong targets exit 1 with the named message; the allowed target passes |
| AC3 | Same dry run with `E2E_USERNAME` unset, then `E2E_PASSWORD` unset; `git grep -n "secrets: inherit"` shows no line in the `e2e` job or `e2e.yml` | Missing secret fails before any test with its name; only the two secrets are passed, by name |
| AC3, AC6 | Local failing run, artifact contents (see "Artifact check" below): the real spec against a stub login page with sentinel dummy credentials, then step 11's `run:` block and step 12's `*.png` selection | The artifact would hold only `.png` files, at least one `failure.png`, no selected file contains either sentinel value, and the screenshot shows the email field blacked out. Fails if `error-context.md`, `.last-run.json` or anything but the masked screenshot would be uploaded |
| AC4 | `e2e/tests/register-patient.spec.ts#healer registers a patient and sees them in the list` (O1: owner runs E2E by hand on `main` against `https://app.healingark.in`) | Sign in, register, patient row visible, job green |
| AC5 | `e2e/scripts/summary.test.mjs#fails when the report is missing or lists no tests`, `#fails and names the failed step`; `git grep -n continue-on-error -- .github/workflows/e2e.yml` empty; config has `retries: 0`, `forbidOnly: true` | No result, no tests or a failure gives a non-zero exit; nothing swallows a failure |
| AC5 | Dry run of the `Check the version has end-to-end tests` step (Task 6, step 3): copy its `run:` block to a scratch file outside the repo; run it in Git Bash from an empty scratch folder (expect exit 1 and `::error::the deployed version has no end-to-end tests`), then from the repo root (expect exit 0); delete the scratch file and folder | Deploying a version without `e2e/tests` fails the `e2e` job instead of passing with nothing run |
| AC6 | `e2e/scripts/summary.test.mjs#fails and names the failed step`; the AC3/AC6 artifact check above (masked `failure.png`, nothing else); O3: owner runs by hand on a branch with the expected last name changed: summary names `see patient in list`, artifact `e2e-failure-screenshots` holds `failure.png` with the email blacked out | Failed test, step and assertion are named; masked screenshot is attached |
| AC7 | `e2e/scripts/summary.test.mjs#splits tests into feature and regression by file`, `#shows none for an empty set` | Feature/regression split by changed file, `none` for an empty set |
| AC7 | Run step 6's commands locally: `git describe --tags --abbrev=0 --match 'v[0-9]*' HEAD^` gives `v0.3.36`, and `git diff --name-only --diff-filter=AMR v0.3.36 HEAD -- e2e/tests` lists `e2e/tests/register-patient.spec.ts` | The first deploy containing this card shows the test under feature and an empty regression set |
| AC8 | `git grep -nE "https?://" -- e2e ':!e2e/package-lock.json' .github/workflows/e2e.yml` shows only the two allowed hosts; `git grep -ni -e jdbc -e postgres -e redis -e kafka -e smtp -e whatsapp -e razorpay -e cloudflare -- e2e ':!e2e/package-lock.json' .github/workflows/e2e.yml` is empty | Only the target URL, through the browser; no other service address or credential |
| AC9, AC10 | `git grep -n -e example.com -e +910000000000 -- e2e/fixtures/test-data.ts` shows both; `git grep -nE "@[a-z0-9.-]+[.][a-z]+" -- e2e ':!e2e/package-lock.json'` shows only `example.com` addresses and two expected hits that are not addresses of anyone: the `@playwright/test` package name, and the `patient@email.com` placeholder that Task 4 uses to find the email field in `e2e/tests/register-patient.spec.ts` (it is the UI's placeholder text, never typed or sent) | Made-up patient defined in the repository; reserved email domain; unreachable phone |
| AC11 | `npm --prefix ui ci && npm --prefix ui test -- --maxWorkers=4 --minWorkers=1` passes with the same test file count as at `<base>`; `git diff --exit-code <base> -- ui/` | The UI unit run picks up no e2e file and still passes |
| AC12 | Read check: `e2e.yml` uses `actions/setup-node@v4` with `node-version: 20` and prints `node --version` before `npm ci` | Node 20, as CI and `ui/Dockerfile` |
| AC1, AC2, AC5 | O2: owner's next production Deploy shows `e2e` after `deploy_vm` with target and version in its log; a Cloud Run `uat` deploy shows `e2e` skipped | Deploy wiring and environment match on real runs |

### Artifact check (AC3, AC6)

Run after Task 6, in Git Bash, before committing slice 2. Nothing here reaches the live site; the local address
appears only on the command line, never in a file. `<scratch>` is a folder outside the repository (for example
the session scratchpad).

1. Write `<scratch>/stub.mjs`, a stub login page served for every path:
   ```js
   import http from 'node:http';
   const html = '<!doctype html><title>stub</title><p><span>fakeuser-SENTINEL@example.com</span></p>'
     + '<input placeholder="Enter your email"><input type="password" placeholder="Enter your password">'
     + '<button>Sign in</button>';
   http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); })
     .listen(4179, '127.0.0.1');
   ```
   Start it in the background with `node "<scratch>/stub.mjs"` and note its process id.
2. `cd e2e && npx playwright install chromium` (downloads the browser into the user's cache, outside the repo).
   If the download is impossible, report it; do not change `playwright.config.ts` to use another browser.
3. From `e2e/`: `E2E_BASE_URL=http://127.0.0.1:4179 E2E_USERNAME=fakeuser-SENTINEL@example.com
   E2E_PASSWORD=fakepass-SENTINEL PLAYWRIGHT_NO_COPY_PROMPT=1 npx playwright test`. Expect exit code 1, failing in
   step `sign in` (`sign-in was refused`, since the stub never leaves `/login`).
4. From the repo root, record what Playwright left before the selection: `find e2e/test-results -type f` and
   `grep -r -a -l -e SENTINEL e2e/test-results`. Write both down in the commit message or builder notes; they
   show what an unfiltered upload would have published (expect `error-context.md` and `.last-run.json` among them).
5. Copy step 11's `run:` block from `.github/workflows/e2e.yml` to `<scratch>/keep-png.sh` and run
   `bash "<scratch>/keep-png.sh"` from the repo root. Then all of these must hold (step 12's `**/*.png` path
   selects the same files):
   - `find e2e/test-results -type f ! -name '*.png'` prints nothing;
   - `find e2e/test-results -type f -name failure.png` prints at least one path;
   - `grep -r -a -l -e SENTINEL e2e/test-results` prints nothing (exit code 1);
   - open each `failure.png` (the Read tool shows images): the email field and the `fakeuser-SENTINEL@example.com`
     text are solid black boxes, and the password field shows only dots.
   If any fails, fix `e2e.yml` step 11 or the `afterEach` hook in Task 4, not the check.
6. Stop the stub server by its process id. Delete `e2e/test-results/`, `e2e/playwright-report/` and the scratch
   files. `git status --porcelain --untracked-files=all` must show only the planned files.

## Living docs to update

- `docs/architecture.md`: `deploy` row and External dependencies, as in Task 8. Required because
  `.github/workflows/e2e.yml` and `.github/workflows/deploy.yml` match `architecture_paths`.
- `docs/adr/0001-end-to-end-tests-after-deploy.md`: new ADR, as `change.md` requires.
- No flow doc: no planned non-test file matches any `docs.flows` path (all files are under `e2e/`,
  `.github/workflows/` or `docs/`), and `impact.md` finds no flow impacted.

## Size

Estimated changed lines counted by `pr-size` (limit 400; `e2e/package-lock.json` and `docs/**` excluded; `e2e/**`
is not a test path for the gate, so the tests count too):

| File | Budget |
|---|---|
| `.github/workflows/e2e.yml` | 100 |
| `.github/workflows/deploy.yml` (added lines) | 20 |
| `e2e/package.json` | 15 |
| `e2e/.gitignore` | 3 |
| `e2e/playwright.config.ts` | 25 |
| `e2e/fixtures/test-data.ts` | 30 |
| `e2e/tests/register-patient.spec.ts` | 75 |
| `e2e/scripts/summary.mjs` | 65 |
| `e2e/scripts/summary.test.mjs` | 45 |
| Total | about 378 / 400 |

Slice 1 is about 258 lines, slice 2 about 120. If a file runs over its budget, shorten comments first; do not
drop a step or a check to fit.
