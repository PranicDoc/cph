# Plan check

Run: 2026-12-13-e2e-tests-on-pr

Plan commit checked: `753c88029d78c1c9b2223ce0c95334be8ac3199f`

| Check | Result |
|---|---|
| 1. Every acceptance criterion maps to a test that would fail without the change | fail (AC3, AC6) |
| 2. Every task names its files, and existing ones exist | pass |
| 3. Every required living doc is listed | pass |
| 4. Inside the approved change and the size limit | fail (the artifact upload breaks AC3 and AC6) |

## Must change: the failure artifact publishes the password

Task 6, step 11 uploads the whole `e2e/test-results/` folder of a public repository. Playwright writes its own
`error-context.md` into that folder for every failed test. `trace: 'off'`, `video: 'off'` and `screenshot: 'off'`
do not turn it off, and the screenshot mask does not apply to it.

Reproduced with `@playwright/test@1.66.0` (the current version, which Task 1 would pin), dummy credentials, the
plan's `use` settings (plus `channel: 'msedge'` to use an installed browser) and a page with the two login
placeholders. After a failed assertion, `test-results/a-t/error-context.md` held a page snapshot with:

```yaml
- textbox "Enter your email": fakeuser-SENTINEL@example.com
- textbox "Enter your password": fakepass-SENTINEL
```

A refused sign-in or a failed consent check in the real test (the AC5 examples) leaves the login page filled, or
fails while signing in, so the artifact would carry the test account's username and could carry its password.
GitHub masks secrets in logs, not inside artifact files. This contradicts AC3 ("neither value appears ... in any
uploaded artifact"), AC6 ("with the username field blacked out") and `impact.md`, Security.

Setting `PLAYWRIGHT_NO_COPY_PROMPT=1` alone is not enough: it was tried, and `error-context.md` is still written
with the error details (which include call logs) and the test source.

What the planner must change:

1. Task 6, step 11: make only the screenshots reach the artifact. Either set `path: e2e/test-results/**/*.png`, or
   delete every file that is not a `.png` under `e2e/test-results/` in a step before the upload (this keeps
   `change.md`'s wording, "`e2e/test-results/` is uploaded"). Also set `PLAYWRIGHT_NO_COPY_PROMPT: "1"` on the
   "Run end-to-end tests" step, so the unmasked page snapshot is never written.
2. Add a row for AC3 (artifacts) and AC6 to "Tests per acceptance criterion" that would fail if anything but the
   masked screenshot were uploaded. For example: a local failing run of the real spec with dummy credentials and
   `E2E_BASE_URL` pointing at a local stub login page, then apply the upload's selection and check that it holds
   only `.png` files and that no selected file contains the dummy values. Today no row looks at the artifact's
   contents; the only evidence for AC6 is the owner opening `failure.png` (O3).

## 1. Acceptance criteria and tests

| AC | Evidence in the plan | Result |
|---|---|---|
| AC1 | `actionlint`, read check of triggers and the `e2e` job, `--list`, O2 | pass |
| AC2 | Dry run of the check step with unset, wrong and allowed targets | pass |
| AC3 | Dry run for missing secrets; nothing checks logs or artifacts for the values | fail |
| AC4 | `register-patient.spec.ts`, O1 | pass |
| AC5 | `summary.test.mjs`, `continue-on-error` grep, `retries: 0`, `forbidOnly` | pass |
| AC6 | `summary.test.mjs#fails and names the failed step`, O3; the upload publishes more than the masked screenshot | fail |
| AC7 | Two `summary.test.mjs` tests and the local `git describe` / `git diff` run | pass |
| AC8, AC9, AC10 | `git grep` checks | pass, see the note on AC9/AC10 |
| AC11 | UI test run and empty `ui/` diff. It is a "nothing changes" criterion, so no test can fail without the change | pass |
| AC12 | Read check of `node-version: 20` | pass |

The selectors the plan names were checked against the source and match: `Login.tsx`, `AuthSchema.ts`,
`Registration.tsx`, `RegistrationSchemas.ts`, `Field.tsx` (`label.tsx` has `data-slot="label"`),
`multi-select-trigger.tsx` (`role="combobox"`), `Patients.tsx` (the "New Patient" link and the table at
`hidden md:block`) and `useOutstandingConsents.ts` (the response is a bare list). The journey was not run.

## 2. Files

All eight tasks name their files. `.github/workflows/deploy.yml`, `docs/architecture.md` and the source files cited
(for example `PatientCreateRequest.java`) exist. The rest are marked new; `docs/adr/` does not exist yet, as the
plan says. `git tag` shows `v0.3.36` as the latest, as the AC7 check expects.

## 3. Living docs

`docs/architecture.md` (required: the two workflows match `architecture_paths`) and the ADR that `change.md` asks
for are listed. No file under `e2e/` or `.github/workflows/` matches a `docs.flows` path.

## 4. Scope and size

The files match `change.md`, "Files expected to change". `factory.config.yml` sets no limit, so the gate's default
of 400 applies (`factory_gates/config.py`, `max_pr_lines`). The budgets sum to 368; `e2e/package-lock.json` and
`docs/**` are excluded. The 32 lines of headroom are small for the fix above plus the 90-line `e2e.yml` and the
75-line spec, but the fix itself adds only a few lines. The one departure from the approved change is the artifact
problem above.

## Also fix while revising (not reasons to fail on their own)

- AC9/AC10 row: the `git grep` for addresses will also show `patient@email.com`, because Task 4 fills the field by
  that placeholder. State it as an expected hit.
- AC5: no row checks the "the deployed version has no end-to-end tests" step (Task 6, step 3). Add it to the
  dry run of the workflow's shell steps.

factory-plan-check: fail
